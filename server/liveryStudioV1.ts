import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
  LIVERY_STUDIO_PANELS,
  VEHICLE_BODY_TYPES,
  sanitizeLiveryStudioConcept,
  type LiveryStudioConcept,
  type LiveryStudioPanelId,
  type VehicleBodyType,
  type VehicleIdentity,
} from '../src/utils/liveryStudioV1.ts';

export const LIVERY_STUDIO_GEMINI_MODEL = 'gemini-4-hydrogen';
const PHOTO_MODELS = [
  { model: 'gemini-4-neon', thinking: 'high', timeoutMs: 95_000 },
  { model: LIVERY_STUDIO_GEMINI_MODEL, thinking: 'xhigh', timeoutMs: 95_000 },
  { model: 'gemini-3.5-flash-lite', thinking: 'high', timeoutMs: 65_000 },
] as const;
export type PhotoReasoning = typeof PHOTO_MODELS[number]['thinking'];
const GEMINI_DEADLINE_MS = 75_000;

export class InvalidLiveryStudioRequest extends Error {}
export class LiveryReferenceUnavailable extends Error {}
export class LiveryReferenceRateLimited extends Error {}
export class LiveryReferenceUnverified extends Error {}
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_REFERENCE_BYTES = 10 * 1024 * 1024;
const DATA_URL_IMAGE_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const VALID_BODY_TYPES = new Set<VehicleBodyType>(VEHICLE_BODY_TYPES.map((b) => b.id));
const VALID_PANELS = new Set<LiveryStudioPanelId>(LIVERY_STUDIO_PANELS);

function parseInlineImage(raw: unknown, label: string): { mimeType: string; data: string } {
  if (typeof raw !== 'string') {
    throw new InvalidLiveryStudioRequest(`Missing ${label} image.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 30) {
    throw new InvalidLiveryStudioRequest(`${label} image exceeds the 4 MiB limit.`);
  }
  const match = DATA_URL_IMAGE_RE.exec(trimmed);
  const mimeType = match?.[1];
  const data = match?.[2].replace(/\s+/g, '') ?? '';
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new InvalidLiveryStudioRequest(`${label} image exceeds the 4 MiB limit.`);
  }
  const signatureMatches = mimeType === 'image/png'
    ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : mimeType === 'image/jpeg'
      ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
      : mimeType === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!mimeType || !signatureMatches || bytes.toString('base64') !== data) {
    throw new InvalidLiveryStudioRequest(`${label} image must be a base64 PNG, JPEG, or WebP data URL.`);
  }
  return { mimeType, data };
}

function normalizeBodyType(raw: unknown): VehicleBodyType {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase() as VehicleBodyType;
    if (VALID_BODY_TYPES.has(clean)) return clean;
    if (/estate|touring|avant|combi|kombi/.test(clean)) return 'wagon';
    if (/crossover|4x4|offroad|jeep/.test(clean)) return 'suv';
    if (/saloon|limousine/.test(clean)) return 'sedan';
    if (/transporter|sprinter|crafter|ambulance/.test(clean)) return 'van';
    if (/sports|supercar|gt/.test(clean)) return 'coupe';
  }
  return 'unknown';
}

function inferVehicleFromFilename(vehicleFilename: string): VehicleIdentity {
  const clean = vehicleFilename
    .replace(/\.(yft|ytd|glb|gltf|obj|xml)$/i, '')
    .replace(/_hi$/i, '')
    .toLowerCase();

  const known: Array<{
    re: RegExp;
    make: string;
    model: string;
    bodyType: VehicleBodyType;
    notes: string;
  }> = [
    { re: /kodiaq/, make: 'Škoda', model: 'Kodiaq', bodyType: 'suv', notes: 'Matched filename hint for Škoda Kodiaq SUV (confirm manually).' },
    { re: /octavia|superb/, make: 'Škoda', model: clean.includes('superb') ? 'Superb' : 'Octavia', bodyType: 'wagon', notes: 'Matched filename hint for Škoda patrol vehicle (confirm body type manually).' },
    { re: /passat|arteon|golf|tiguan|touareg|t6|transporter|crafter/, make: 'Volkswagen', model: clean.includes('tiguan') ? 'Tiguan' : clean.includes('touareg') ? 'Touareg' : clean.includes('golf') ? 'Golf' : clean.includes('crafter') ? 'Crafter' : clean.includes('t6') || clean.includes('transporter') ? 'Transporter' : 'Passat', bodyType: /tiguan|touareg/.test(clean) ? 'suv' : /crafter|transporter|t6/.test(clean) ? 'van' : /golf/.test(clean) ? 'hatchback' : 'wagon', notes: 'Matched filename hint for Volkswagen (confirm manually).' },
    { re: /bmw|f11|g31|x5|m5|530|330/, make: 'BMW', model: clean.includes('x5') ? 'X5' : clean.includes('330') ? '3 Series' : '5 Series', bodyType: clean.includes('x5') ? 'suv' : /f11|g31|touring/.test(clean) ? 'wagon' : 'sedan', notes: 'Matched filename hint for BMW (confirm manually).' },
    { re: /merc|sprinter|vito|eclass|eklasse|amg|gle|ml/, make: 'Mercedes-Benz', model: clean.includes('sprinter') ? 'Sprinter' : clean.includes('vito') ? 'Vito' : clean.includes('gle') ? 'GLE' : 'E-Class', bodyType: /sprinter|vito/.test(clean) ? 'van' : /gle|ml/.test(clean) ? 'suv' : 'wagon', notes: 'Matched filename hint for Mercedes-Benz (confirm manually).' },
    { re: /audi|a6|a4|rs6|q7|q8/, make: 'Audi', model: clean.includes('q8') ? 'Q8' : clean.includes('q7') ? 'Q7' : clean.includes('rs6') ? 'RS6 Avant' : clean.includes('a4') ? 'A4' : 'A6', bodyType: /q7|q8/.test(clean) ? 'suv' : 'wagon', notes: 'Matched filename hint for Audi (confirm manually).' },
    { re: /explorer|fpis|fpiu|tahoe|charger|durango|crown|cvpi|taurus/, make: /tahoe/.test(clean) ? 'Chevrolet' : /charger|durango/.test(clean) ? 'Dodge' : 'Ford', model: /tahoe/.test(clean) ? 'Tahoe' : /charger/.test(clean) ? 'Charger Pursuit' : /durango/.test(clean) ? 'Durango Pursuit' : /explorer|fpiu/.test(clean) ? 'Police Interceptor Utility' : 'Patrol Vehicle', bodyType: /tahoe|explorer|fpiu|durango|suv/.test(clean) ? 'suv' : 'sedan', notes: 'Matched patrol filename hint (confirm make/model manually).' },
    { re: /rav4|hilux|landcruiser|corolla|camry/, make: 'Toyota', model: clean.includes('rav4') ? 'RAV4' : clean.includes('hilux') ? 'Hilux' : 'Patrol Vehicle', bodyType: clean.includes('hilux') ? 'pickup' : clean.includes('rav4') ? 'suv' : 'sedan', notes: 'Matched filename hint for Toyota (confirm manually).' },
    { re: /kia|ceed|sportage|sorento|stinger/, make: 'Kia', model: clean.includes('sportage') ? 'Sportage' : clean.includes('sorento') ? 'Sorento' : clean.includes('stinger') ? 'Stinger' : 'Ceed', bodyType: /sportage|sorento/.test(clean) ? 'suv' : clean.includes('stinger') ? 'sedan' : 'wagon', notes: 'Matched filename hint for Kia (confirm manually).' },
    { re: /volvo|v90|v60|xc60|xc90/, make: 'Volvo', model: clean.includes('xc90') ? 'XC90' : clean.includes('xc60') ? 'XC60' : clean.includes('v60') ? 'V60' : 'V90', bodyType: /xc/.test(clean) ? 'suv' : 'wagon', notes: 'Matched filename hint for Volvo (confirm manually).' },
  ];

  for (const item of known) {
    if (item.re.test(clean)) {
      return {
        make: item.make,
        model: item.model,
        bodyType: item.bodyType,
        confidence: 'medium',
        notes: item.notes,
        source: 'heuristic',
      };
    }
  }

  return {
    make: 'Unknown',
    model: clean ? clean.replace(/[_-]+/g, ' ').trim() : 'Imported Vehicle',
    bodyType: 'unknown',
    confidence: 'low',
    notes: 'No reliable filename match. Enter the make, model, and body type manually.',
    source: 'heuristic',
  };
}

export interface IdentifyVehicleRequest {
  frontImage: string;
  sideImage: string;
  rearImage: string;
  vehicleFilename?: string;
  partNames?: string[];
}

export async function identifyVehicleFromCaptures(
  ai: GoogleGenAI | null,
  input: IdentifyVehicleRequest
): Promise<{ identity: VehicleIdentity; source: 'gemini_vision' | 'heuristic' }> {
  const front = parseInlineImage(input.frontImage, 'Front');
  const side = parseInlineImage(input.sideImage, 'Side');
  const rear = parseInlineImage(input.rearImage, 'Rear');
  const vehicleFilename = typeof input.vehicleFilename === 'string' ? input.vehicleFilename.trim().slice(0, 160) : '';
  const partNames = Array.isArray(input.partNames)
    ? input.partNames.filter((n): n is string => typeof n === 'string').slice(0, 40).map((n) => n.slice(0, 48))
    : [];

  if (ai) {
    try {
      const identity = await identifyWithGemini(ai, front, side, rear, vehicleFilename, partNames);
      return { identity, source: 'gemini_vision' };
    } catch {
      // Keep vehicle setup usable when the provider is unavailable or returns invalid data.
    }
  }
  return { identity: inferVehicleFromFilename(vehicleFilename), source: 'heuristic' };
}

async function identifyWithGemini(
  ai: GoogleGenAI,
  front: ReturnType<typeof parseInlineImage>,
  side: ReturnType<typeof parseInlineImage>,
  rear: ReturnType<typeof parseInlineImage>,
  vehicleFilename: string,
  partNames: string[]
): Promise<VehicleIdentity> {
  const response = await ai.models.generateContent({
    model: LIVERY_STUDIO_GEMINI_MODEL,
    contents: {
      parts: [
        { text: 'Front view of imported 3D vehicle:' },
        { inlineData: front },
        { text: 'Side profile view of imported 3D vehicle:' },
        { inlineData: side },
        { text: 'Rear view of imported 3D vehicle:' },
        { inlineData: rear },
        {
          text:
            `Identify this vehicle strictly from the front, side, and rear 3D viewport renders.` +
            (vehicleFilename ? ` Imported file name (secondary hint only): "${vehicleFilename}".` : '') +
            (partNames.length ? ` Mesh/bone hints: ${partNames.slice(0, 16).join(', ')}.` : '') +
            ` Return make, model, bodyType (one of: ${VEHICLE_BODY_TYPES.map((b) => b.id).join(', ')}), confidence (high, medium, low), and a concise 1-sentence notes string describing the visual cues you observed. If uncertain, prefer lower confidence and honest naming rather than guessing.`,
        },
      ],
    },
    config: {
      systemInstruction:
        'You are an automotive identification specialist analyzing 3D vehicle renders (front, side, rear). Identify real-world make, model, and body type accurately and concisely.',
      abortSignal: AbortSignal.timeout(GEMINI_DEADLINE_MS),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          make: { type: Type.STRING },
          model: { type: Type.STRING },
          bodyType: { type: Type.STRING },
          confidence: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['make', 'model', 'bodyType', 'confidence', 'notes'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini vision returned an empty vehicle identification response.');
  }

  let parsed: { make?: string; model?: string; bodyType?: string; confidence?: string; notes?: string };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini vision returned an unreadable identification payload.');
  }

  if (typeof parsed?.make !== 'string' || typeof parsed.model !== 'string' || !parsed.make.trim() || !parsed.model.trim()) {
    throw new Error('Gemini did not return a vehicle make and model.');
  }
  const confidence = parsed.confidence === 'high' || parsed.confidence === 'medium' ? parsed.confidence : 'low';
  return {
    make: parsed.make.trim().slice(0, 64),
    model: parsed.model.trim().slice(0, 80),
    bodyType: normalizeBodyType(parsed.bodyType),
    confidence,
    notes: typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 220) : '',
    source: 'gemini_vision',
  };
}

export interface GenerateLiveryConceptsRequest {
  prompt: string;
  vehicle: {
    make: string;
    model: string;
    bodyType: VehicleBodyType;
  };
  availablePanels: LiveryStudioPanelId[];
  textEligiblePanels: Array<Exclude<LiveryStudioPanelId, 'bumper_front'>>;
  rejectedPanels?: Array<{ panel: LiveryStudioPanelId; reason: string }>;
  vehicleFilename?: string;
  referenceImages?: unknown;
  hasEmblem?: boolean;
}

function parseReferenceImages(raw: unknown) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 6) {
    throw new InvalidLiveryStudioRequest('Choose up to 6 livery reference photos.');
  }
  const images = raw.map((image, index) => parseInlineImage(image, `Reference photo ${index + 1}`));
  if (images.reduce((bytes, image) => bytes + Buffer.byteLength(image.data, 'base64'), 0) > MAX_REFERENCE_BYTES) {
    throw new InvalidLiveryStudioRequest('The reference photos exceed 10 MiB in total.');
  }
  return images;
}

function providerStatus(error: unknown): number {
  if (typeof error !== 'object' || error === null) return 0;
  if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode;
  if ('status' in error && typeof error.status === 'number') return error.status;
  return 0;
}

export async function requestLiveryPhotoAnalysis(
  ai: GoogleGenAI,
  instructions: string,
  pictures: Array<{ mimeType:string; data:string }>,
  schema: Record<string,unknown>,
  requestSignal?: AbortSignal,
  accept?: (text: string) => boolean
) {
  const input = [
    { type: 'text' as const, text: instructions },
    ...pictures.map(({ mimeType, data }) => ({ type: 'image' as const, mime_type: mimeType, data })),
  ];
  let quota = false;
  let unverified = false;
  for (const choice of PHOTO_MODELS) {
    requestSignal?.throwIfAborted();
    const deadline = AbortSignal.timeout(choice.timeoutMs);
    const signal = requestSignal ? AbortSignal.any([requestSignal, deadline]) : deadline;
    let response: Awaited<ReturnType<GoogleGenAI['interactions']['create']>>;
    try {
      response = await ai.interactions.create({
        model: choice.model,
        input,
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema },
        generation_config: { thinking_level: choice.thinking, max_output_tokens: 16384 },
      }, { signal, maxRetries: 0 });
      signal.throwIfAborted();
    } catch (error) {
      requestSignal?.throwIfAborted();
      const status = providerStatus(error);
      quota ||= status === 429;
      if (deadline.aborted || [403, 404, 408, 429, 500, 502, 503, 504].includes(status)
        || error instanceof Error && ['AbortError', 'TimeoutError', 'RequestTimeoutError'].includes(error.name)) continue;
      throw error;
    }
    if (response.output_text && (!accept || accept(response.output_text))) {
      return { text: response.output_text, model: choice.model, thinkingLevel: choice.thinking };
    }
    unverified = true;
  }
  if (unverified) {
    throw new LiveryReferenceUnverified('Photo analysis returned no verifiable match.');
  }
  if (quota) {
    throw new LiveryReferenceRateLimited('Photo analysis reached its Gemini quota. Your photos are still selected. Try again later or make a draft in Photo concept options.');
  }
  throw new LiveryReferenceUnavailable('Photo analysis is temporarily unavailable. Try again or make a draft in Photo concept options.');
}

const namedLiveryColors: ReadonlyArray<[RegExp, string]> = [
  [/^(silver|striebor)/, '#D6D9DE'], [/^(white|biel)/, '#F5F7FA'],
  [/^(black|ciern)/, '#111827'], [/^(gra[ye]y?|siv)/, '#7F8894'],
  [/^(blue|modr)/, '#0052CC'], [/^(yellow|zlt)/, '#FFD21F'],
  [/^(red|cerven)/, '#D92D20'], [/^(green|zelen)/, '#15803D'],
  [/^(orange|oranz)/, '#FF6C19'], [/^(purple|fial)/, '#7834BC'],
];

function readRequestedPalette(prompt: string): Array<string | undefined> {
  const hexColors = prompt.match(/#[0-9a-f]{6}\b/gi);
  if (hexColors) return hexColors;
  const text = prompt.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/["“][^"”]*["”]/g, '');
  const colors = [...text.matchAll(/\b[a-z]+\b/g)].flatMap((match) => {
    const color = namedLiveryColors.find(([pattern]) => pattern.test(match[0]))?.[1];
    return color ? [color] : [];
  });
  const distinct = [...new Set(colors)];
  if (distinct.length === 2 && !['#D6D9DE', '#F5F7FA', '#111827', '#7F8894'].includes(distinct[0])) {
    return [undefined, ...distinct];
  }
  return distinct;
}

function buildDeterministicConcepts(
  prompt: string,
  vehicle: { make: string; model: string; bodyType: VehicleBodyType },
  availablePanels: LiveryStudioPanelId[],
  textEligiblePanels: Array<Exclude<LiveryStudioPanelId, 'bumper_front'>>
): LiveryStudioConcept[] {
  const lower = prompt.toLowerCase();
  const sidePanels = availablePanels.filter((p): p is LiveryStudioPanelId =>
    p === 'left_side' || p === 'right_side' || p === 'bumper_front' || p === 'bumper_rear'
  );
  const topPanels = availablePanels.filter((p): p is LiveryStudioPanelId =>
    p === 'hood' || p === 'roof' || p === 'trunk'
  );
  const vehicleLabel = [vehicle.make, vehicle.model].filter((s) => s && s !== 'Unknown').join(' ') || 'Vehicle';
  const isTall = vehicle.bodyType === 'suv' || vehicle.bodyType === 'van' || vehicle.bodyType === 'truck' || vehicle.bodyType === 'pickup';
  const beltH = isTall ? 0.48 : 0.44;
  const textH = isTall ? 0.31 : 0.30;

  // Detect theme palette & lettering cleanly from user prompt
  const isSlovak = /slovak|slovensk|pol[ií]cia|\bsk\b/.test(lower);
  const isCzech = /czech|[cč]esk|policie|\bcz\b/.test(lower);
  const isGerman = /german|polizei|110|de\b/.test(lower);
  const isEms = /ems|medic|ambulance|z[aá]chrann|paramedic|155/.test(lower);
  const isFire = /fire|hasi[cč]|fd\b|150|rescue/.test(lower);
  const isTaxi = /taxi|cab/.test(lower);
  const isRacing = /race|racing|gt|rally|motorsport|track|drift/.test(lower);
  const isStealth = /stealth|ghost|black|dark|tactical|swat|interceptor/.test(lower);

  let primaryWord = 'POLICE';
  if (isEms) primaryWord = /z[aá]chrann|slovak|sk\b/.test(lower) ? 'ZÁCHRANNÁ' : 'AMBULANCE';
  else if (isFire) primaryWord = /hasi[cč]|slovak|czech/.test(lower) ? 'HASIČI' : 'FIRE RESCUE';
  else if (isTaxi) primaryWord = 'TAXI';
  else if (isRacing) primaryWord = 'MOTORSPORT';
  else if (isSlovak) primaryWord = 'POLÍCIA';
  else if (isCzech) primaryWord = 'POLICIE';
  else if (isGerman) primaryWord = 'POLIZEI';
  else if (!/police|patrol|sheriff|interceptor|swat/.test(lower)) primaryWord = '';

  // Extract explicit quoted text from prompt if present (e.g. "SHERIFF" or "158")
  const quoted = prompt.match(/["“]([^"”]{1,28})["”]/);
  if (quoted && quoted[1].trim()) {
    primaryWord = quoted[1].trim();
  }

  let base1 = '#D6D9DE';
  let accent1 = '#0052CC';
  let secondary1 = '#D8FF00';
  let text1 = '#111827';

  if (isEms) {
    base1 = '#F4F6F8'; accent1 = '#D92D20'; secondary1 = '#EAB308'; text1 = '#111827';
  } else if (isFire) {
    base1 = '#C81E1E'; accent1 = '#FACC15'; secondary1 = '#FFFFFF'; text1 = '#FFFFFF';
  } else if (isTaxi) {
    base1 = '#FACC15'; accent1 = '#111827'; secondary1 = '#FFFFFF'; text1 = '#111827';
  } else if (isRacing) {
    base1 = '#F8FAFC'; accent1 = '#E11D48'; secondary1 = '#1D4ED8'; text1 = '#0F172A';
  } else if (isStealth) {
    base1 = '#1C1F24'; accent1 = '#3B82F6'; secondary1 = '#94A3B8'; text1 = '#E5E7EB';
  } else if (isCzech) {
    base1 = '#D8DCE2'; accent1 = '#0047AB'; secondary1 = '#EAB308'; text1 = '#111827';
  } else if (isGerman) {
    base1 = '#D6DAE0'; accent1 = '#004494'; secondary1 = '#D9F900'; text1 = '#FFFFFF';
  }

  const [baseOverride, accentOverride, secondaryOverride] = readRequestedPalette(prompt);
  base1 = baseOverride || base1;
  accent1 = accentOverride || accent1;
  secondary1 = secondaryOverride || secondary1;

  const makeSideTexts = (color: string, outlineColor: string | undefined, text: string, heightNorm = textH) => {
    const out: LiveryStudioConcept['texts'] = [];
    if (!text) return out;
    if (textEligiblePanels.includes('left_side')) {
      out.push({ id: 'left_main', text, color, outlineColor, panel: 'left_side', alongNorm: 0.52, heightNorm, sizeNorm: 0.16, bold: true });
    }
    if (textEligiblePanels.includes('right_side')) {
      out.push({ id: 'right_main', text, color, outlineColor, panel: 'right_side', alongNorm: 0.52, heightNorm, sizeNorm: 0.16, bold: true });
    }
    if (textEligiblePanels.includes('hood')) {
      out.push({ id: 'hood_main', text, color, outlineColor, panel: 'hood', alongNorm: 0.56, heightNorm: 0, sizeNorm: 0.16, bold: true });
    }
    if (textEligiblePanels.includes('trunk')) {
      out.push({ id: 'trunk_main', text, color, outlineColor, panel: 'trunk', alongNorm: 0.5, heightNorm: 0, sizeNorm: 0.15, bold: true });
    }
    if (!out.length) {
      for (const panel of textEligiblePanels) {
        out.push({ id: `${panel}_main`, text, color, outlineColor, panel, alongNorm: 0.5, heightNorm: 0, sizeNorm: 0.14, bold: true });
      }
    }
    return out;
  };

  // Concept 1: Modern Diagonal / High-Visibility Patrol (matches clean European beltline + readable door & hood text)
  const concept1 = sanitizeLiveryStudioConcept(
    {
      id: 'concept_hi_vis',
      title: `${vehicleLabel} · Diagonal Beltline`,
      subtitle: 'Continuous diagonal beltline stripe & clean door/hood lettering',
      rationale: `Calibrated for a ${vehicle.bodyType} profile with a continuous beltline stripe across doors, fenders, and bumpers plus upright high-contrast lettering.`,
      baseColor: base1,
      accentColor: accent1,
      secondaryColor: secondary1,
      stripes: [
        ...(sidePanels.length
          ? [
              {
                id: 'c1_main_belt',
                label: 'Continuous Diagonal Beltline',
                color: accent1,
                secondaryColor: secondary1,
                pattern: 'diagonal_chevron' as const,
                panels: sidePanels,
                heightNorm: beltH,
                thicknessNorm: isTall ? 0.17 : 0.15,
                startZNorm: 0,
                endZNorm: 1,
                angleDeg: 28,
              },
            ]
          : []),
        ...(topPanels.length && !sidePanels.length
          ? [
              {
                id: 'c1_hood_band',
                label: 'Hood Center Accent',
                color: accent1,
                secondaryColor: secondary1,
                pattern: 'double' as const,
                panels: topPanels,
                heightNorm: 0.5,
                thicknessNorm: 0.15,
                widthNorm: 0.24,
              },
            ]
          : []),
      ],
      texts: makeSideTexts(text1, base1 === '#1C1F24' ? '#0B0F19' : undefined, primaryWord),
    },
    0,
    availablePanels,
    textEligiblePanels
  );

  // Concept 2: Clean Twin-Stripe Classic (solid beltline + crisp secondary pinstripe + subtle racing hood bands)
  const concept2 = sanitizeLiveryStudioConcept(
    {
      id: 'concept_classic_stripe',
      title: `${vehicleLabel} · Classic Twin-Stripe`,
      subtitle: 'Crisp full-length body stripe with contrasting accent pinstripe',
      rationale: `Clean horizontal wraparound line emphasizing the ${vehicle.bodyType} shoulder crease for maximum readability and timeless fleet appearance.`,
      baseColor: baseOverride || (isFire ? '#B91C1C' : '#F3F4F6'),
      accentColor: accent1,
      secondaryColor: secondary1,
      stripes: [
        ...(sidePanels.length
          ? [
              {
                id: 'c2_twin_belt',
                label: 'Wraparound Twin Stripe',
                color: accent1,
                secondaryColor: secondary1,
                pattern: 'double' as const,
                panels: sidePanels,
                heightNorm: beltH + 0.02,
                thicknessNorm: isTall ? 0.13 : 0.12,
                startZNorm: 0,
                endZNorm: 1,
              },
            ]
          : []),
        ...(topPanels.length
          ? [
              {
                id: 'c2_top_stripe',
                label: 'Hood & Roof Twin Lines',
                color: accent1,
                secondaryColor: secondary1,
                pattern: 'double' as const,
                panels: topPanels.filter((p) => p === 'hood' || p === 'roof'),
                heightNorm: 0.5,
                thicknessNorm: 0.12,
                widthNorm: 0.20,
              },
            ]
          : []),
      ],
      texts: makeSideTexts(isFire ? '#FFFFFF' : '#0F172A', undefined, primaryWord, textH - 0.01),
    },
    1,
    availablePanels,
    textEligiblePanels
  );

  // Concept 3: Battenburg / Tactical Pursuit (dark or high-vis 2-row checkered flank + bold contrast lettering)
  const base3 = baseOverride || (isStealth || isRacing ? '#111827' : '#1E293B');
  const concept3 = sanitizeLiveryStudioConcept(
    {
      id: 'concept_battenburg',
      title: `${vehicleLabel} · ${isRacing ? 'Track Stripe' : 'Battenburg Response'}`,
      subtitle: isRacing
        ? 'Motorsport finish with sharp accent bands & sponsor text'
        : 'Two-row high-visibility Battenburg flank blocks',
      rationale: `A high-contrast design for the ${vehicle.bodyType} silhouette with a lower visibility band and outlined lettering.`,
      baseColor: base3,
      accentColor: secondary1,
      secondaryColor: accent1,
      stripes: [
        ...(sidePanels.length
          ? [
              {
                id: 'c3_battenburg',
                label: isRacing ? 'Lower Body Accent' : 'Battenburg Visibility Band',
                color: accent1,
                secondaryColor: secondary1,
                pattern: isRacing ? ('solid' as const) : ('battenburg' as const),
                panels: sidePanels,
                heightNorm: isTall ? 0.44 : 0.40,
                thicknessNorm: isTall ? 0.18 : 0.16,
                startZNorm: 0,
                endZNorm: 1,
              },
            ]
          : []),
        ...(topPanels.length
          ? [
              {
                id: 'c3_hood_center',
                label: 'Center Hood Stripe',
                color: secondary1,
                secondaryColor: accent1,
                pattern: 'solid' as const,
                panels: topPanels,
                heightNorm: 0.5,
                thicknessNorm: 0.14,
                widthNorm: 0.18,
              },
            ]
          : []),
      ],
      texts: makeSideTexts('#FFFFFF', '#0F172A', primaryWord, isTall ? 0.62 : 0.58),
    },
    2,
    availablePanels,
    textEligiblePanels
  );

  return [concept1, concept2, concept3];
}

export async function generateLiveryStudioConcepts(
  ai: GoogleGenAI | null,
  input: GenerateLiveryConceptsRequest,
  signal?: AbortSignal
): Promise<{ concepts: LiveryStudioConcept[]; source: 'gemini' | 'deterministic_v1' | 'photo_palette'; model?: string; thinkingLevel?: PhotoReasoning }> {
  const referenceImages = parseReferenceImages(input.referenceImages);
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim().slice(0, 600) : '';
  if (!prompt && !referenceImages.length) {
    throw new InvalidLiveryStudioRequest('Describe the desired livery (colors, stripes, agency or text) before generating.');
  }

  const availablePanels = Array.isArray(input.availablePanels)
    ? input.availablePanels.filter((p): p is LiveryStudioPanelId => typeof p === 'string' && VALID_PANELS.has(p as LiveryStudioPanelId))
    : [];
  if (!availablePanels.length) {
    throw new InvalidLiveryStudioRequest('No verified paintable panels are available on this vehicle.');
  }

  const textEligiblePanels = Array.isArray(input.textEligiblePanels)
    ? (input.textEligiblePanels as unknown[]).filter(
        (p): p is Exclude<LiveryStudioPanelId, 'bumper_front'> =>
          typeof p === 'string' && p !== 'bumper_front' && availablePanels.includes(p as LiveryStudioPanelId)
      )
    : [];

  const vehicle = {
    make: typeof input.vehicle?.make === 'string' && input.vehicle.make.trim() ? input.vehicle.make.trim().slice(0, 64) : 'Unknown',
    model: typeof input.vehicle?.model === 'string' && input.vehicle.model.trim() ? input.vehicle.model.trim().slice(0, 80) : 'Vehicle',
    bodyType: normalizeBodyType(input.vehicle?.bodyType),
  };

  const rejectedPanels = Array.isArray(input.rejectedPanels)
    ? input.rejectedPanels.filter((item) => item && VALID_PANELS.has(item.panel) && typeof item.reason === 'string').slice(0, LIVERY_STUDIO_PANELS.length)
    : [];
  const rejectedNotes = rejectedPanels.length
    ? `Do NOT place stripes or text on these rejected/ambiguous UV panels: ${rejectedPanels.map((item) => `${item.panel} (${item.reason.slice(0, 220)})`).join('; ')}.`
    : 'All listed availablePanels have verified independent UV space.';
  if (ai) {
    try {
      const result = await generateWithGemini(ai, prompt, vehicle, availablePanels, textEligiblePanels, rejectedNotes,
        referenceImages, referenceImages.length > 0 && input.hasEmblem === true, signal);
      return { ...result, source: 'gemini' };
    } catch (error) {
      signal?.throwIfAborted();
      if (referenceImages.length) {
        if (!(error instanceof LiveryReferenceRateLimited || error instanceof LiveryReferenceUnavailable || error instanceof LiveryReferenceUnverified)) {
          throw new Error('Gemini could not generate a usable livery from the reference photos.');
        }
      }
    }
  }
  if (referenceImages.length) {
    const palette = await sampleReferencePalette(referenceImages, signal);
    if (!palette) throw new InvalidLiveryStudioRequest('Could not read the selected photos. Choose a valid JPEG, PNG or WebP.');
    const concept = buildDeterministicConcepts(`${palette.join(' ')} ${prompt}`, vehicle, availablePanels, textEligiblePanels)[0];
    return {
      source: 'photo_palette',
      concepts: [{
        ...concept,
        title: 'Reference color draft',
        subtitle: 'Local layout using colors sampled from the photos',
        rationale: 'Check the colors in 3D. Lettering and glass decals require a verified photo reconstruction; any text in this draft comes from the design prompt.',
      }],
    };
  }
  return { concepts: buildDeterministicConcepts(prompt, vehicle, availablePanels, textEligiblePanels), source: 'deterministic_v1' };
}

async function sampleReferencePalette(images: ReturnType<typeof parseReferenceImages>, signal?: AbortSignal) {
  const swatch = createCanvas(48, 32);
  const context = swatch.getContext('2d');
  const colors = new Map<number, number>();
  const neutrals = new Map<number, number>();
  for (const { data } of images) {
    signal?.throwIfAborted();
    const image = await loadImage(Buffer.from(data, 'base64')).catch(() => null);
    if (!image) continue;
    context.clearRect(0, 0, swatch.width, swatch.height);
    context.drawImage(image, image.width * .19, image.height * .25, image.width * .62, image.height * .5,
      0, 0, swatch.width, swatch.height);
    const pixels = context.getImageData(0, 0, swatch.width, swatch.height).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 220) continue;
      const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const high = Math.max(...rgb), low = Math.min(...rgb);
      if (high < 42) continue;
      const table = high - low > 42 ? colors : neutrals;
      const key = rgb.reduce((value, channel) => value * 256 + Math.min(255, Math.round(channel / 32) * 32), 0);
      table.set(key, (table.get(key) || 0) + 1);
    }
  }
  signal?.throwIfAborted();
  const rank = (table: Map<number, number>) => [...table.keys()].sort((a, b) => table.get(b)! - table.get(a)!);
  const [base] = rank(neutrals);
  const [accent, ...remaining] = rank(colors);
  if (base === undefined && accent === undefined) return null;
  const secondary = remaining.find(color => [0, 8, 16].some(shift => Math.abs((color >> shift & 255) - (accent >> shift & 255)) >= 64));
  return [base ?? 0xeeeeee, accent ?? 0x252930, secondary ?? (base !== undefined && base < 0x999999 ? 0xeeeeee : 0x252930)]
    .map(color => `#${color.toString(16).padStart(6, '0')}`);
}

async function generateWithGemini(
  ai: GoogleGenAI,
  prompt: string,
  vehicle: GenerateLiveryConceptsRequest['vehicle'],
  availablePanels: LiveryStudioPanelId[],
  textEligiblePanels: GenerateLiveryConceptsRequest['textEligiblePanels'],
  rejectedNotes: string,
  referenceImages: ReturnType<typeof parseReferenceImages>,
  hasEmblem: boolean,
  signal?: AbortSignal
) {
  const fromPhotos = referenceImages.length > 0;
  const conceptCount = fromPhotos ? 1 : 3;
  const instructions = `${fromPhotos
    ? 'Reconstruct ONE livery from the supplied reference photos. Match the same design and exact visible writing. Compare views, ignore lights/reflections/plates and omit unobserved artwork.'
    : 'Create 3 distinct, clean, vehicle-specific livery concepts.'}
Target vehicle: ${vehicle.make} ${vehicle.model} (${vehicle.bodyType}).
User prompt: "${prompt}"
Verified panels allowed for stripes: ${availablePanels.join(', ')}
Verified panels allowed for readable independent text: ${textEligiblePanels.length ? textEligiblePanels.join(', ') : 'NONE (omit all texts)'}
${rejectedNotes}

Design rules for our 3D geometry projection baker:
- Use solid baseColor (#RRGGBB), 3D stripes (pattern: 'solid' | 'double' | 'diagonal_chevron' | 'battenburg'), and readable text (short agency/unit/callsign words).
- For a continuous stripe that actually wraps around the body, include matching panels in one stripe with consistent height and thickness.
- Never invent UV coordinates. Only specify 3D panel placement parameters (heightNorm, alongNorm, sizeNorm).
- Use the exact requested words and palette when the prompt provides them, preserving accents and letter case.
- Put requested side lettering on both verified flanks unless the brief restricts it to one side. Prefer a long body band plus a prominent wordmark when both sides support text.
- Keep text contrast high against its background. Place door lettering clearly above or below the stripe.
${fromPhotos ? `Photo matching:
- Side stripe heightNorm is the fraction from the lowest painted bodywork to the top of the roof, excluding lights and antennae. Use startZNorm/endZNorm on the full vehicle (0 rear, 1 front); endHeightNorm optionally slopes the stripe to a different height at endZNorm. Use separate stripes for straight and sloped sections. For closely spaced diagonal marks use diagonal_chevron with secondaryColor equal to background and repeatCount (colored marks across this stripe's Z range).
- For a shoulder stripe with a dashed fender section, end the solid stripe where the dashes begin. If the fender curves down toward the headlight, slope the dashes down toward the front with a lower endHeightNorm. Keep each stripe off adjacent panels unless the reference shows it there.
- For hatch or bumper bands, use widthNorm as a fraction of vehicle half-width (1 is full width) so a short accent can stop either side of center. On the trunk panel this renders a horizontal height-based band.
- Side text uses alongNorm on the full vehicle (0 rear, 1 front) and heightNorm on the painted body. Match how much of the doors the lettering spans. On hood or roof, alongNorm goes from back (0) to front (1); on rear, alongNorm goes from bottom (0) to top (1), and heightNorm is the lateral offset (0 center, negative toward viewer left). Put the main agency lettering before smaller markings in the list. Leave clear space between placements so they fit separately.
- ${hasEmblem ? 'If an emblem appears in the photos, place the supplied local art by specifying artwork: "emblem" and text: "Emblem" in the placement. Use sizeNorm for the emblem height.' : 'No separate emblem art was supplied. Omit symbols and emblems.'}
- Use the rationale to mention visual details you could not reproduce on the allowed surfaces.`
    : '- Make the 3 concepts genuinely distinct in layout and personality.'}`;
  const systemInstruction = `You are an automotive livery designer for FiveM. Return exactly ${conceptCount} geometry-projected livery concept(s).`;
  const schema = {
    type: 'object',
    properties: {
      concepts: {
        type: 'array',
        minItems: conceptCount,
        maxItems: conceptCount,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            subtitle: { type: 'string' },
            rationale: { type: 'string' },
            baseColor: { type: 'string' },
            accentColor: { type: 'string' },
            secondaryColor: { type: 'string' },
            stripes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  color: { type: 'string' },
                  secondaryColor: { type: 'string' },
                  pattern: { type: 'string' },
                  panels: { type: 'array', items: { type: 'string' } },
                  heightNorm: { type: 'number' },
                  thicknessNorm: { type: 'number' },
                  startZNorm: { type: 'number' },
                  endZNorm: { type: 'number' },
                  ...(fromPhotos && {
                    endHeightNorm: { type: 'number' },
                    repeatCount: { type: 'integer' },
                  }),
                  angleDeg: { type: 'number' },
                  widthNorm: { type: 'number' },
                },
                required: ['id', 'label', 'color', 'pattern', 'panels', 'heightNorm', 'thicknessNorm'],
              },
            },
            texts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  text: { type: 'string' },
                  color: { type: 'string' },
                  outlineColor: { type: 'string' },
                  panel: { type: 'string' },
                  alongNorm: { type: 'number' },
                  heightNorm: { type: 'number' },
                  sizeNorm: { type: 'number' },
                  bold: { type: 'boolean' },
                  ...(hasEmblem && { artwork: { type: 'string', enum: ['emblem'] } }),
                },
                required: ['id', 'text', 'color', 'panel', 'alongNorm', 'heightNorm', 'sizeNorm'],
              },
            },
          },
          required: ['id', 'title', 'subtitle', 'rationale', 'baseColor', 'accentColor', 'secondaryColor', 'stripes', 'texts'],
        },
      },
    },
    required: ['concepts'],
  };
  const readConcepts = (text: string | undefined) => {
    let parsed: { concepts?: Partial<LiveryStudioConcept>[] };
    try { parsed = JSON.parse(text || ''); } catch { return null; }
    if (!Array.isArray(parsed?.concepts) || parsed.concepts.length !== conceptCount ||
      parsed.concepts.some(concept => !concept || typeof concept.title !== 'string')) return null;
    const concepts = parsed.concepts.map((concept, idx) =>
      sanitizeLiveryStudioConcept({ ...concept, id: `livery_v1_${idx + 1}` }, idx, availablePanels, textEligiblePanels,
        { photoMatch: fromPhotos, hasEmblem })
    );
    return concepts.every(concept => concept.stripes.length || concept.texts.length) ? concepts : null;
  };
  let model: string = LIVERY_STUDIO_GEMINI_MODEL;
  let thinkingLevel: PhotoReasoning | undefined;
  let responseText: string | undefined;
  if (fromPhotos) {
    const result = await requestLiveryPhotoAnalysis(ai, `${systemInstruction}\n\n${instructions}`, referenceImages, schema, signal,
      text => Boolean(readConcepts(text)));
    responseText = result.text;
    model = result.model;
    thinkingLevel = result.thinkingLevel;
  } else {
    const response = await ai.models.generateContent({
      model,
      contents: instructions,
      config: {
        systemInstruction,
        abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(GEMINI_DEADLINE_MS)]) : AbortSignal.timeout(GEMINI_DEADLINE_MS),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    });
    responseText = response.text;
  }

  const concepts = readConcepts(responseText);
  if (!concepts) throw new Error('Gemini returned no usable livery concepts.');
  return { concepts, model, ...(thinkingLevel && { thinkingLevel }) };
}
