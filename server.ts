import { config } from 'dotenv';
import express from 'express';
import type { ErrorRequestHandler } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  adaptLayersToVehicleUvLayout,
  analyzeAndReconstructReferencePhotos,
  executeConversationalEditCommand,
  generateUvAwareLiveryVariations,
  searchLiveryKnowledgeLibrary,
  type LiveryVariationSpec,
} from './src/utils/liveryKnowledgeLibrary.ts';
import type { VehicleUvLayoutAnalysis } from './src/utils/liveryUvMapper.ts';
import { assetExportCapabilities, exportReadyToPaint } from './server/readyToPaintExport.ts';
import { advancedUvRequest } from './server/advancedUvApi.ts';
import { emergencyLightsRequest, emergencyLightsCapabilities } from './server/emergencyLights.ts';
import { convertElsToNonElsRequest } from './server/elsToNonElsConverter.ts';
import { offlinePhotoRouter } from './server/offlinePhoto.ts';
import { configureStudioCredits, creditErrorHandler } from './server/credits/index.ts';
import { resolveServerListenOptions, shouldServeStaticDist } from './server/serverConfig.ts';
import { uploadChunksRouter, zipBodyMiddleware } from './server/uploadChunks.ts';
import { identifyVehicleFromCaptures, generateLiveryStudioConcepts, InvalidLiveryStudioRequest, LiveryReferenceUnavailable, LiveryReferenceRateLimited } from './server/liveryStudioV1.ts';
import { reconstructPhotoLivery } from './server/photoLivery.ts';
import { licensePlateRequest } from './server/licensePlates.ts';
import { markNativeModelArchive } from './server/modelExportMark.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Match the documented local setup while keeping environment variables authoritative.
config({ path: [path.join(__dirname, '.env.local'), path.join(__dirname, '.env')], quiet: true });

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const billing = await configureStudioCredits(app);
  const billOperation = billing?.guard || ((_req, _res, next) => next());
  app.use(express.json({ limit: '25mb', verify: (req: express.Request, _res, bytes) => { if (billing) req.studioRawBody = Buffer.from(bytes); } }));
  app.use('/api/upload-chunks', uploadChunksRouter());
  app.use('/api/photo-render', offlinePhotoRouter(billing));

  let vehicleExportBusy = false;
  app.post('/api/vehicle-export/model-mark', zipBodyMiddleware, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    if (!Buffer.isBuffer(req.body)) { res.status(400).json({ error: 'Expected the exported native models in a ZIP.' }); return; }
    vehicleExportBusy = true;
    try {
      res.type('application/zip').send(Buffer.from(await markNativeModelArchive(req.body)));
    } catch (error) {
      res.status(422).json({ error: error instanceof Error ? error.message : 'The SKYTOOL model mark could not be written.' });
    } finally { vehicleExportBusy = false; }
  });
  app.post('/api/license-plates', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    if (!Buffer.isBuffer(req.body)) { res.status(400).json({ error: 'Expected the original vehicle files in a ZIP.' }); return; }
    vehicleExportBusy = true;
    try {
      const result = await licensePlateRequest(req.body);
      if ('inspection' in result) res.json(result.inspection);
      else {
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        res.type('application/zip').send(Buffer.from(result.bytes));
      }
    } catch (error) {
      res.status(422).json({ error: error instanceof Error ? error.message : 'Slovak plate export failed.' });
    } finally { vehicleExportBusy = false; }
  });
  app.post('/api/livery-studio/photo-wrap', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    if (!Buffer.isBuffer(req.body)) { res.status(400).json({ error: 'Expected a ZIP containing the vehicle and its reference photos.' }); return; }
    vehicleExportBusy = true;
    const operation = new AbortController();
    const disconnected = () => { if (!res.writableEnded) operation.abort(); };
    res.once('close', disconnected);
    try {
      const result = await reconstructPhotoLivery(getGeminiClient(), req.body, operation.signal);
      if (!operation.signal.aborted) {
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        res.type('application/zip').send(Buffer.from(result.bytes));
      }
    } catch (error) {
      if (!operation.signal.aborted) {
        const code = error instanceof LiveryReferenceRateLimited ? 429 : error instanceof LiveryReferenceUnavailable ? 503 : 422;
        // Provider errors can contain private request data. Only local reconstruction errors are exposed.
        const message = error instanceof Error && !('rawResponse' in error) && !('statusCode' in error)
          ? error.message : 'The photo-analysis service could not complete the request.';
        res.status(code).json({ error: message });
      }
    } finally { res.off('close', disconnected); vehicleExportBusy = false; }
  });
  app.get('/api/emergency-lights/capabilities', async (_req, res) => res.json(await emergencyLightsCapabilities()));
  app.post('/api/emergency-lights', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    vehicleExportBusy = true;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error('Expected an Emergency Lights ZIP request.');
      const result = await emergencyLightsRequest(req.body);
      if ('inspection' in result) res.json(result.inspection);
      else { res.setHeader('Content-Disposition', `attachment; filename="${result.filename || 'emergency_lights_vehicle.zip'}"`); res.type('application/zip').send(Buffer.from(result.bytes)); }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unsupported emergency light modification.';
      res.status(422).json({ error: reason, modelChanged: false, unsupportedModifications: [reason] });
    } finally { vehicleExportBusy = false; }
  });
  app.post('/api/emergency-lights/convert-els', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    vehicleExportBusy = true;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error('Expected an ELS conversion ZIP request.');
      const result = await convertElsToNonElsRequest(req.body);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.type('application/zip').send(Buffer.from(result.bytes));
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'ELS to Non-ELS conversion failed.';
      res.status(422).json({ error: reason, modelChanged: false, unsupportedModifications: [reason] });
    } finally { vehicleExportBusy = false; }
  });
  app.get('/api/vehicle-export/capabilities', async (_req, res) => res.json(await assetExportCapabilities()));
  app.post('/api/advanced-uv', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle operation is running. Try again shortly.' }); return; }
    vehicleExportBusy = true;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error('Expected a ZIP native UV request.');
      const result = await advancedUvRequest(req.body);
      if ('inspection' in result) res.json(result.inspection);
      else res.type('application/zip').send(Buffer.from(result.bytes));
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unsupported native UV operation.';
      res.status(422).json({ error: reason, unsupportedModifications: [reason], modelChanged: false });
    } finally { vehicleExportBusy = false; }
  });
  app.post('/api/vehicle-export', zipBodyMiddleware, billOperation, async (req, res) => {
    if (vehicleExportBusy) { res.status(409).json({ error: 'Another native vehicle export is running. Try again shortly.' }); return; }
    vehicleExportBusy = true;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error('Expected a ZIP export request.');
      const result = await exportReadyToPaint(req.body);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(Buffer.from(result.bytes));
    } catch (error) {
      res.status(422).json({ error: error instanceof Error ? error.message : 'Native asset export failed. No vehicle was exported.' });
    } finally { vehicleExportBusy = false; }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', aiMode: getGeminiClient() ? 'gemini' : 'uv_knowledge_engine' });
  });

  // 1. Semantic Search over Livery Knowledge Library
  app.post('/api/ai/library-search', (req, res) => {
    const query = String(req.body?.query || '');
    const category = req.body?.category || 'all';
    const results = searchLiveryKnowledgeLibrary(query, category);
    res.json({ results });
  });

  // Livery Studio V1: Gemini Vision Vehicle Identification (front, side, rear viewport captures)
  app.post('/api/livery-studio/identify', async (req, res) => {
    try {
      const result = await identifyVehicleFromCaptures(getGeminiClient(), {
        frontImage: req.body?.frontImage,
        sideImage: req.body?.sideImage,
        rearImage: req.body?.rearImage,
        vehicleFilename: req.body?.vehicleFilename,
        partNames: req.body?.partNames,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof InvalidLiveryStudioRequest) res.status(400).json({ error: error.message });
      else res.status(502).json({ error: 'Vehicle identification failed.' });
    }
  });

  // Livery Studio V1: prompt concepts or a reference reconstruction (baked in the browser)
  app.post('/api/livery-studio/concepts', billOperation, async (req, res) => {
    const operation = new AbortController();
    const disconnected = () => { if (!res.writableEnded) operation.abort(); };
    res.once('close', disconnected);
    try {
      const result = await generateLiveryStudioConcepts(getGeminiClient(), {
        prompt: req.body?.prompt,
        vehicle: req.body?.vehicle,
        availablePanels: req.body?.availablePanels,
        textEligiblePanels: req.body?.textEligiblePanels,
        rejectedPanels: req.body?.rejectedPanels,
        vehicleFilename: req.body?.vehicleFilename,
        referenceImages: req.body?.referenceImages,
        hasEmblem: req.body?.hasEmblem,
      }, operation.signal);
      if (operation.signal.aborted) return;
      res.json(result);
    } catch (error) {
      if (operation.signal.aborted) return;
      if (error instanceof InvalidLiveryStudioRequest) res.status(400).json({ error: error.message });
      else if (error instanceof LiveryReferenceRateLimited) res.status(429).json({ error: error.message });
      else if (error instanceof LiveryReferenceUnavailable) res.status(503).json({ error: error.message });
      else res.status(502).json({ error: 'Livery generation failed. Retry or use different reference photos.' });
    } finally {
      res.off('close', disconnected);
    }
  });

  // 2. Multi-Variation UV-Aware AI Livery Generator
  app.post('/api/ai/livery', billOperation, async (req, res) => {
    const prompt = String(
      req.body?.prompt ||
        'Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics.'
    );
    const vehicleName = String(req.body?.vehicleName || 'kodiaqpz_hi');
    const uvAnalysis = (req.body?.uvAnalysis || null) as VehicleUvLayoutAnalysis | null;

    const baseline = generateUvAwareLiveryVariations(prompt, vehicleName, uvAnalysis);
    const ai = getGeminiClient();

    if (!ai) {
      return res.json({
        source: 'uv_knowledge_engine',
        spec: baseline.variations[0],
        variations: baseline.variations,
        retrievedReferences: baseline.retrievedReferences,
      });
    }

    try {
      const refContext = baseline.retrievedReferences
        .map(
          (r) =>
            `- ${r.entry.title} (${r.entry.agency}): Base ${r.entry.baseCoatHex}, Stripe ${r.entry.secondaryCoatHex}, Palette: ${r.entry.colorPalette.map((c) => `${c.name}=${c.hex}`).join(', ')}`
        )
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: `Design 3 distinct, editable automotive UV livery variations for vehicle "${vehicleName}" based on user prompt: "${prompt}".
Retrieved Reference Library Specifications:
${refContext}

Ensure each variation includes 4 to 5 layers with valid types ('stripe', 'battenburg', 'hood_wrap', 'roof_wrap', 'door_number', 'text_decal', 'chevron_rear', 'gradient_fade', 'sponsor_stack'), hex colors (#RRGGBB), and crisp un-mirrored callsign text.`,
        config: {
          systemInstruction:
            'You are a lead automotive livery designer for FiveM and 3D Vehicle Studio. Separate AI design layout from deterministic UV texture baking by returning structured editable layers.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              variations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    variationId: { type: Type.STRING },
                    variationLabel: { type: Type.STRING },
                    styleBadge: { type: Type.STRING },
                    liveryTitle: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                    baseCoatHex: { type: Type.STRING },
                    secondaryCoatHex: { type: Type.STRING },
                    pearlescentHex: { type: Type.STRING },
                    metalness: { type: Type.NUMBER },
                    roughness: { type: Type.NUMBER },
                    layers: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          name: { type: Type.STRING },
                          type: { type: Type.STRING },
                          u: { type: Type.NUMBER },
                          v: { type: Type.NUMBER },
                          width: { type: Type.NUMBER },
                          height: { type: Type.NUMBER },
                          rotation: { type: Type.NUMBER },
                          color: { type: Type.STRING },
                          secondaryColor: { type: Type.STRING },
                          text: { type: Type.STRING },
                          subtext: { type: Type.STRING },
                          opacity: { type: Type.NUMBER },
                          blendMode: { type: Type.STRING },
                        },
                        required: [
                          'id',
                          'name',
                          'type',
                          'u',
                          'v',
                          'width',
                          'height',
                          'rotation',
                          'color',
                          'secondaryColor',
                          'text',
                          'subtext',
                          'opacity',
                          'blendMode',
                        ],
                      },
                    },
                  },
                  required: [
                    'variationId',
                    'variationLabel',
                    'styleBadge',
                    'liveryTitle',
                    'rationale',
                    'baseCoatHex',
                    'secondaryCoatHex',
                    'pearlescentHex',
                    'metalness',
                    'roughness',
                    'layers',
                  ],
                },
              },
            },
            required: ['variations'],
          },
        },
      });

      const rawText = response.text;
      if (rawText) {
        const parsed = JSON.parse(rawText) as { variations?: LiveryVariationSpec[] };
        if (parsed.variations && parsed.variations.length > 0) {
          const adaptedVariations: LiveryVariationSpec[] = parsed.variations.map((v, idx) => ({
            ...v,
            referencedEntryIds: baseline.retrievedReferences.map((r) => r.entry.id),
            layers: adaptLayersToVehicleUvLayout(
              v.layers.map((l, lIdx) => ({
                ...l,
                id: l.id || `gemini_v${idx + 1}_l${lIdx + 1}`,
                visible: true,
                locked: false,
                mirrorFlanks:
                  l.type === 'stripe' ||
                  l.type === 'battenburg' ||
                  l.type === 'text_decal' ||
                  l.type === 'door_number' ||
                  l.type === 'gradient_fade',
              })),
              uvAnalysis
            ),
          }));

          return res.json({
            source: 'gemini-3.8-flash',
            spec: adaptedVariations[0],
            variations: adaptedVariations,
            retrievedReferences: baseline.retrievedReferences,
          });
        }
      }
    } catch (_err) {
      // Fallback to deterministic UV-aware variation generator on network/quota error
    }

    return res.json({
      source: 'uv_knowledge_engine',
      spec: baseline.variations[0],
      variations: baseline.variations,
      retrievedReferences: baseline.retrievedReferences,
    });
  });

  // 3. Multimodal Reference-to-Livery Photo Analysis & Reconstruction
  app.post('/api/ai/reference-analyze', billOperation, async (req, res) => {
    const referenceTitle = String(
      req.body?.referenceTitle || 'Slovak Police Patrol Reference Set'
    );
    const photoNames: string[] = Array.isArray(req.body?.photoNames)
      ? req.body.photoNames.map(String)
      : ['front_quarter.jpg', 'side_profile.jpg'];
    let extractedHintText = String(req.body?.extractedHintText || '');
    let dominantHexes: string[] = Array.isArray(req.body?.dominantHexes)
      ? req.body.dominantHexes.map(String)
      : [];
    const imageDataUrls: string[] = Array.isArray(req.body?.imageDataUrls)
      ? req.body.imageDataUrls.map(String)
      : [];
    const uvAnalysis = (req.body?.uvAnalysis || null) as VehicleUvLayoutAnalysis | null;

    const ai = getGeminiClient();
    if (ai && imageDataUrls.length > 0) {
      try {
        const parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        > = [];
        for (const dataUrl of imageDataUrls.slice(0, 3)) {
          const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
          if (match) {
            parts.push({
              inlineData: {
                mimeType: match[1],
                data: match[2],
              },
            });
          }
        }
        if (parts.length > 0) {
          parts.push({
            text: 'Analyze these vehicle reference photographs. Extract dominant hex colors (#RRGGBB), visible agency/callsign text, and stripe pattern keywords.',
          });
          const visionRes = await ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: { parts },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  detectedCallsignText: { type: Type.STRING },
                  dominantHexColors: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['detectedCallsignText', 'dominantHexColors'],
              },
            },
          });
          if (visionRes.text) {
            const parsed = JSON.parse(visionRes.text) as {
              detectedCallsignText?: string;
              dominantHexColors?: string[];
            };
            if (parsed.detectedCallsignText) {
              extractedHintText += ` ${parsed.detectedCallsignText}`;
            }
            if (parsed.dominantHexColors && parsed.dominantHexColors.length >= 2) {
              dominantHexes = parsed.dominantHexColors;
            }
          }
        }
      } catch (_err) {
        // Proceed with deterministic photo analysis
      }
    }

    const analysis = analyzeAndReconstructReferencePhotos(
      referenceTitle,
      photoNames,
      extractedHintText,
      dominantHexes,
      uvAnalysis
    );
    res.json({ analysis });
  });

  // 4. Conversational AI Editing Assistant
  app.post('/api/ai/edit-command', billOperation, async (req, res) => {
    const command = String(req.body?.command || '');
    const currentState = req.body?.currentState;
    const referenceOrLibrarySpec = req.body?.referenceOrLibrarySpec || null;

    if (!currentState || !Array.isArray(currentState.layers)) {
      return res.status(400).json({ error: 'Missing currentState.layers' });
    }

    const result = executeConversationalEditCommand(
      command,
      currentState,
      referenceOrLibrarySpec
    );
    res.json(result);
  });

  // Read-only local converted Non-ELS showcase (only active when generated under ignored .local/non-els-demo/converted/)
  const NON_ELS_SHOWCASE_DIR = path.join(__dirname, '.local', 'non-els-demo', 'converted');
  const NON_ELS_SHOWCASE_FILES = [
    'mercedespoliti.yft',
    'mercedespoliti_hi.yft',
    'mercedespoliti.ytd',
    'carcols.meta',
    'carvariations.meta',
    'vehicles.meta',
  ] as const;
  const NON_ELS_SHOWCASE_ALLOWLIST = new Set<string>([
    ...NON_ELS_SHOWCASE_FILES,
    'els-conversion-report.json',
    'NON_ELS_INSTALL.txt',
    'mercedespoliti_non_els.zip',
  ]);
  app.get('/api/demo/non-els-showcase', (_req, res) => {
    const available = NON_ELS_SHOWCASE_FILES.every((name) =>
      fs.existsSync(path.join(NON_ELS_SHOWCASE_DIR, name))
    );
    if (!available) return res.json({ available: false });
    res.json({
      available: true,
      title: 'Danish police Mercedes E Klasse (Non-ELS)',
      subtitle: 'siren1–siren6 active · extra_5 preserved',
      files: [...NON_ELS_SHOWCASE_FILES],
      extraFiles: ['els-conversion-report.json', 'NON_ELS_INSTALL.txt'].filter((name) =>
        fs.existsSync(path.join(NON_ELS_SHOWCASE_DIR, name))
      ),
      zipUrl: '/api/demo/non-els-showcase/mercedespoliti_non_els.zip',
    });
  });
  app.get('/api/demo/non-els-showcase/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!NON_ELS_SHOWCASE_ALLOWLIST.has(filename)) {
      return res.status(404).json({ error: 'Showcase asset not found' });
    }
    const targetPath = path.join(NON_ELS_SHOWCASE_DIR, filename);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Showcase asset not available' });
    }
    const payload = fs.readFileSync(targetPath);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(payload.byteLength));
    if (filename.endsWith('.zip')) {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Type', 'application/zip');
    } else if (filename.endsWith('.meta')) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    } else if (filename.endsWith('.json')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    } else if (filename.endsWith('.txt')) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    } else {
      res.setHeader('Content-Type', 'application/octet-stream');
    }
    res.status(200).send(payload);
  });

  app.use(creditErrorHandler);
  const handleApiError: ErrorRequestHandler = (err, req, res, next) => {
    if (!req.path.startsWith('/api/')) return next(err);
    const status = err.type === 'entity.too.large' ? 413 : err.status === 400 ? 400 : 500;
    res.status(status).json({ error: status === 413 ? 'Request body is too large' :
      status === 400 ? 'Invalid JSON request body' : 'Unable to process API request' });
  };
  app.use(handleApiError);

  app.use('/api', (req, res) => {
    console.warn(`[api 404] ${req.method} ${req.originalUrl}`);
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const distPath = path.resolve(__dirname, 'dist');
  const hasDistBuild = fs.existsSync(path.join(distPath, 'index.html'));
  const useStaticDist = shouldServeStaticDist(process.env, hasDistBuild);

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true' || Boolean(process.env.NGINX_PORT);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, watch: null } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const { port, host } = resolveServerListenOptions(process.argv, process.env);
  const server = app.listen(port, host, () => {
    console.log(`Skytool server listening on http://${host}:${port}`);
  });
  server.on('error', (err) => {
    console.error('Unable to start studio server:', err.message);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Unable to initialize studio server:', err);
  process.exit(1);
});
