import { spawn, execFile } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, readdir, rm, stat } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { unzipSync, strFromU8 } from 'fflate';
import { validateOfflineSnapshot, type OfflinePhotoSnapshot, type OfflinePhotoStatus } from '../src/utils/offlinePhoto.ts';
import type { StudioBilling } from './credits/index.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), storage = path.join(root, '.local/photo-renders');
const execute = promisify(execFile), hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const exists = async (file: string) => { try { return (await stat(file)).isFile(); } catch { return false; } };

export async function photoRenderExecutable() {
  if (process.env.BLENDER_PATH) return await exists(process.env.BLENDER_PATH) ? process.env.BLENDER_PATH : null;
  const local = path.join(root, '.local/blender/blender-4.5.15-windows-x64/blender.exe');
  if (await exists(local)) return local;
  const base = path.join(process.env.ProgramFiles || 'C:/Program Files', 'Blender Foundation');
  for (const entry of await readdir(base).catch(() => [])) if (/^Blender 4\.5/.test(entry)) { const file = path.join(base, entry, 'blender.exe'); if (await exists(file)) return file; }
  return null;
}

export async function photoRenderCapabilities() {
  const file = await photoRenderExecutable();
  if (!file) return { available: false, engine: 'Blender Cycles', reason: 'Run SETUP-PHOTO-RENDER.cmd in the project folder, or set BLENDER_PATH to Blender 4.5 LTS, then retry.' };
  try {
    const { stdout } = await execute(file, ['--background', '--version'], { windowsHide: true, timeout: 15000, maxBuffer: 16384 });
    if (!/Blender 4\.5\./.test(stdout)) throw new Error('This bridge currently validates Blender 4.5 LTS only.');
    return { available: true, engine: stdout.split(/\r?\n/)[0], reason: '' };
  } catch (error) { return { available: false, engine: 'Blender Cycles', reason: error instanceof Error ? error.message : 'Blender could not start.' }; }
}

/** Validate before extraction; uploaded code/native files and unreferenced entries are forbidden. */
export function decodePhotoArchive(bytes: Uint8Array) {
  let expanded = 0; const names = new Set<string>();
  if (!bytes.length || bytes.length > 256 * 1024 * 1024) throw new Error('Photo snapshot exceeds the 256 MiB upload budget.');
  const files = unzipSync(bytes, { filter: entry => {
    expanded += entry.originalSize;
    if (names.has(entry.name) || names.size >= 40000) throw new Error('Duplicate or excessive photo archive entries.'); names.add(entry.name);
    if (expanded > 512 * 1024 * 1024 || entry.originalSize > 128 * 1024 * 1024) throw new Error('Photo snapshot exceeds the decompression budget.');
    if (entry.name !== 'manifest.json' && !/^(buffers|images)\/[a-zA-Z0-9_-]+\.(bin|png)$/.test(entry.name)) throw new Error('Unsafe or unsupported photo archive entry.');
    if (entry.name === 'manifest.json' && entry.originalSize > 8 * 1024 * 1024) throw new Error('Photo manifest is too large.');
    return true;
  } });
  if (!files['manifest.json']) throw new Error('Missing offline photo manifest.');
  const snapshot: unknown = JSON.parse(strFromU8(files['manifest.json'])); validateOfflineSnapshot(snapshot);
  const used = new Set(['manifest.json']);
  const verify = (file: string, expected: string) => { const bytes = files[file]; if (!bytes || hash(bytes) !== expected) throw new Error(`Photo resource checksum mismatch: ${file}.`); used.add(file); return bytes; };
  for (const image of snapshot.images) {
    const data = verify(image.file, image.sha256);
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length < 33 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a || view.getUint32(16) !== image.width || view.getUint32(20) !== image.height || data[24] !== 8 || ![2, 6].includes(data[25]) || data[28] !== 0) throw new Error('Expected a bounded non-interlaced RGB/RGBA8 PNG texture.');
  }
  for (const mesh of snapshot.meshes) {
    for (const [name, b] of Object.entries({ ...mesh.attributes, indices: mesh.indices, triangleMaterials: mesh.triangleMaterials })) {
      const bytes = verify(b.file, b.sha256); if (bytes.length !== b.count * b.itemSize * 4) throw new Error(`Incorrect buffer length: ${b.file}.`);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let offset = 0; offset < bytes.length; offset += 4) {
        if (name === 'indices') { if (view.getUint32(offset, true) >= mesh.attributes.position.count) throw new Error('Triangle index exceeds source vertex count.'); }
        else if (name === 'triangleMaterials') { if (view.getUint32(offset, true) >= mesh.materials.length) throw new Error('Invalid triangle material assignment.'); }
        else if (!Number.isFinite(view.getFloat32(offset, true))) throw new Error('Non-finite photo vertex/UV.');
      }
    }
    // Affine matrix must be invertible; zero scale is not a valid conversion.
    const a = mesh.matrix, determinant = a[0] * (a[5] * a[10] - a[9] * a[6]) - a[4] * (a[1] * a[10] - a[9] * a[2]) + a[8] * (a[1] * a[6] - a[5] * a[2]);
    if (Math.abs(determinant) < 1e-12 || a[3] !== 0 || a[7] !== 0 || a[11] !== 0 || a[15] !== 1) throw new Error('Unsupported non-affine/singular photo transform.');
  }
  if (Object.keys(files).length !== used.size) throw new Error('Unreferenced photo archive entries are not supported.');
  return { files, snapshot };
}

type Job = OfflinePhotoStatus & { directory: string; child?: ChildProcess; started: number; timer?: ReturnType<typeof setTimeout>; billingId?: string; settlement?: Promise<void> };
const jobs = new Map<string, Job>();
const publicJob = ({ id, state, progress, error, limitations }: Job): OfflinePhotoStatus => ({ id, state, progress, limitations, ...(error ? { error } : {}) });

async function validatedRender(directory: string) {
  const report = JSON.parse(await readFile(path.join(directory, 'validation.json'), 'utf8'));
  const png = await readFile(path.join(directory, 'photo.png'));
  if (!report.validated || report.engine !== 'CYCLES' || report.width !== 3840 || report.height !== 2160 || report.vehicleMeshes < 1 || png.readUInt32BE(16) !== 3840 || png.readUInt32BE(20) !== 2160 || report.pngSha256 !== hash(png)) throw new Error('Independent renderer validation failed.');
}
async function pruneJobs(paidStorage = false) {
  const retention = paidStorage ? 24 * 3_600_000 : 3_600_000;
  const retained = [...jobs.values()].filter(x => x.state !== 'running').sort((a, b) => b.started - a.started);
  for (const [index, job] of retained.entries()) if (!paidStorage && index >= 2 || Date.now() - job.started > retention) {
    if (path.dirname(job.directory) !== storage || !/^[a-f0-9-]{36}$/.test(path.basename(job.directory))) throw new Error('Unsafe render cleanup directory.');
    await rm(job.directory, { recursive: true, force: true }); jobs.delete(job.id);
  }
  // Remove expired artifacts left by a previous server run as well.
  for (const name of await readdir(storage).catch(() => [])) {
    if (!/^[a-f0-9-]{36}$/.test(name) || jobs.has(name)) continue;
    const directory = path.join(storage, name), info = await stat(directory);
    if (path.dirname(directory) === storage && info.isDirectory() && Date.now() - info.mtimeMs > retention) await rm(directory, { recursive: true, force: true });
  }
}

export function offlinePhotoRouter(billing: StudioBilling = null) {
  const router = express.Router(); let preparing = false;
  router.get('/capabilities', async (_req, res) => res.json(await photoRenderCapabilities()));
  router.post('/jobs', express.raw({ type: 'application/zip', limit: '256mb' }), billing?.guard || ((_req, _res, next) => next()), async (req, res) => {
    if (preparing || [...jobs.values()].some(job => job.state === 'running')) { res.status(409).json({ error: 'Another offline render is running.' }); return; }
    preparing = true; let job: Job | undefined;
    try {
      if (!Buffer.isBuffer(req.body)) throw new Error('Expected an actual offline scene ZIP.');
      const { files, snapshot } = decodePhotoArchive(req.body);
      const capability = await photoRenderCapabilities(); if (!capability.available) throw new Error(capability.reason);
      const executable = await photoRenderExecutable(); if (!executable) throw new Error('Blender is unavailable.');
      await pruneJobs(!!billing); const id = randomUUID(), directory = path.join(storage, id);
      job = { id, directory, state: 'running', progress: 'Preparing Cycles scene…', limitations: snapshot.limitations, started: Date.now(), billingId: req.studioOperation }; jobs.set(id, job);
      await mkdir(directory, { recursive: true });
      for (const [name, bytes] of Object.entries(files)) { const file = path.join(directory, name); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, bytes); }
      const active = job, child = spawn(executable, ['--background', '--factory-startup', '--disable-autoexec', '--threads', '6', '--python-exit-code', '1', '--python', path.join(root, 'tools/photo-render/render.py'), '--', directory], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      active.child = child;
      let log = '', pending = '';
      const consume = (chunk: Buffer) => {
        const text = chunk.toString(); log = (log + text).slice(-24000); pending = (pending + text).slice(-8000);
        const lines = pending.split(/\r?\n/); pending = lines.pop()!;
        for (const line of lines) if (line.startsWith('SKYTOOL_PROGRESS ')) active.progress = line.slice(17, 217);
        else if (/Rendering \d+|Sample \d+|Rendered \d+/.test(line)) active.progress = line.split('|').at(-1)!.trim().slice(0, 200);
      };
      child.stdout!.on('data', consume); child.stderr!.on('data', consume);
      const fail = async (reason: string) => {
        if (active.state === 'running') { active.state = 'failed'; active.error = reason; active.progress = 'Render failed.'; }
        clearTimeout(active.timer);
        if (active.billingId) await billing?.fail(active.billingId, reason).catch(() => { console.error('Render credit release will be recovered automatically.'); });
      };
      child.on('error', error => { void fail(error.message); });
      child.on('close', async code => {
        clearTimeout(active.timer); active.child = undefined;
        await writeFile(path.join(directory, 'renderer.log'), log).catch(() => {});
        if (active.state !== 'running') return;
        try {
          if (code !== 0) {
            const details = await readFile(path.join(directory, 'failure.json'), 'utf8').then(JSON.parse).catch(() => null);
            throw new Error(details?.error || `Cycles exited (${code}). Check the local renderer log; no preview image was substituted.`);
          }
          await validatedRender(directory);
          if (active.state !== 'running') return; // Cancellation during artifact I/O is terminal.
          active.settlement = (async () => {
            if (active.billingId) await billing?.complete(active.billingId);
            active.state = 'complete'; active.progress = '4K render ready.';
          })();
          await active.settlement;
        } catch (error) { await fail(error instanceof Error ? error.message : 'Render validation failed.'); }
      });
      active.timer = setTimeout(() => { void fail('Render exceeded the 90 minute limit.'); child.kill(); }, 90 * 60_000); active.timer.unref();
      res.status(202).json(publicJob(active));
    } catch (error) {
      if (job) { job.state = 'failed'; job.error = error instanceof Error ? error.message : 'Render preparation failed.'; }
      res.status(422).json({ error: error instanceof Error ? error.message : 'Unsupported offline render.', geometrySubstituted: false });
    } finally { preparing = false; }
  });
  router.use('/jobs/:id', (req, _res, next) => {
    if (!billing) { next(); return; }
    const id = String(req.params.id);
    billing.requireOwner(req, id, /\/(image|report)$/.test(req.path)).then(async operation => {
      if (!jobs.has(id) && operation.state === 'captured' && /^[a-f0-9-]{36}$/.test(id)) {
        // Reopen a paid completed artifact after a server restart, independently verifying it again.
        const directory = path.join(storage, id), info = await stat(directory).catch(() => null);
        if (info?.isDirectory() && Date.now() - info.mtimeMs <= 24 * 3_600_000) {
          await validatedRender(directory);
          const snapshot = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8')) as OfflinePhotoSnapshot;
          jobs.set(id, { id, state: 'complete', progress: '4K render ready.', limitations: snapshot.limitations, directory, started: info.mtimeMs, billingId: operation.id });
        }
      }
      next();
    }).catch(next);
  });
  router.get('/jobs/:id', (req, res) => { const job = jobs.get(req.params.id); if (!job) { res.status(404).json({ error: 'Render job not found.' }); return; } res.json(publicJob(job)); });
  router.delete('/jobs/:id', async (req, res, next) => {
    try {
    const job = jobs.get(req.params.id); if (!job) { res.status(404).json({ error: 'Render job not found.' }); return; }
    if (job.settlement) await job.settlement.catch(() => {});
    if (job.state === 'running') { job.state = 'cancelled'; job.progress = 'Render cancelled.'; clearTimeout(job.timer); job.child?.kill(); if (job.billingId) await billing?.fail(job.billingId, 'Render cancelled'); }
    res.json(publicJob(job));
    } catch (error) { next(error); }
  });
  for (const artifact of ['image', 'report']) router.get(`/jobs/:id/${artifact}`, (req, res) => {
    const job = jobs.get(String(req.params.id));
    if (!job) { res.status(404).json({ error: 'Render job not found.' }); return; }
    if (job.state !== 'complete') { res.status(409).json({ error: 'No validated completed render is available.' }); return; }
    res.download(path.join(job.directory, artifact === 'image' ? 'photo.png' : 'validation.json'), artifact === 'image' ? 'skytool_ultra_4k.png' : 'skytool_render_validation.json');
  });
  return router;
}
