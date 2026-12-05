import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { zipSync, unzipSync, strToU8 } from 'fflate';

// Source-only, portable project archive. Local secrets, vehicles, SDKs, build
// output and dependencies stay on this PC; setup restores dependencies elsewhere.
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '.local/github-upload/livefivemstudio-latest.zip');
const prefix = 'livefivemstudio/';
const roots = new Set(['src', 'server', 'scripts', 'docs', 'tests', 'tools', 'public', '.agents', '.specify', 'specs']);
const ignored = new Set(['bin', 'obj', 'node_modules', '.git', '.local', 'dist', 'build', 'coverage']);
const files = {};
async function collect(relative = '') {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    const name = relative ? `${relative}/${entry.name}` : entry.name;
    // An extracted project's previous manifest must not hash itself into the new one.
    if (name === 'PROJECT-ARCHIVE.json') continue;
    if (entry.isSymbolicLink()) continue;
    // Share only reviewed skills and project infrastructure, never agent credentials,
    // local feature selection, adapters or workflow execution/cache state.
    if (name.startsWith('.agents/') && name !== '.agents/skills' && !/^\.agents\/skills\/speckit-[^/]+(?:\/|$)/.test(name)) continue;
    if (name === '.specify/feature.json' || name === '.specify/integrations/packages' || name === '.specify/integrations/packages.json'
      || /^\.specify\/extensions\/[^/]+\/local-config\.yml$/.test(name)
      || (name.startsWith('.specify/') && /(?:^|\/)(?:__pycache__|\.cache|runs)(?:\/|$)/.test(name))) continue;
    if (entry.isDirectory()) {
      if (ignored.has(entry.name) || (!relative && !roots.has(entry.name))) continue;
      await collect(name);
    } else if (entry.isFile()) {
      if ((entry.name.startsWith('.env') && name !== '.env.example') || /\.(log|yft|ytd|zip|dll|exe|pdb)$/i.test(entry.name)) continue;
      files[`${prefix}${name}`] = new Uint8Array(await readFile(path.join(root, name)));
    }
  }
}
await collect();
const hash = (data) => createHash('sha256').update(data).digest('hex');
const manifest = { createdAt: new Date().toISOString(), format: 'portable_project_source',
  files: Object.entries(files).map(([name, bytes]) => ({ path: name.slice(prefix.length), bytes: bytes.length, sha256: hash(bytes) })) };
files[`${prefix}PROJECT-ARCHIVE.json`] = strToU8(JSON.stringify(manifest, null, 2));
const zipped = zipSync(files, { level: 6 });
const unpacked = unzipSync(zipped);
assert.equal(Object.keys(unpacked).length, Object.keys(files).length);
for (const [name, bytes] of Object.entries(files)) assert.equal(hash(unpacked[name]), hash(bytes), `Archive verification failed: ${name}`);
assert.equal(manifest.files.length, Object.keys(unpacked).length - 1);
for (const item of manifest.files) assert.equal(hash(unpacked[`${prefix}${item.path}`]), item.sha256, `Manifest verification failed: ${item.path}`);
for (const required of ['package.json', 'package-lock.json', 'START-WINDOWS.cmd', 'scripts/start-local.ps1', 'scripts/setup-asset-export.ps1', 'server/readyToPaintExport.ts', 'tools/AssetExportCli/Program.cs', 'docs/READY-TO-PAINT.md', '.specify/memory/constitution.md', '.specify/integration.json', '.specify/project-setup.json', '.agents/skills/speckit-specify/SKILL.md', '.agents/skills/speckit-bug-assess/SKILL.md', 'scripts/setup-spec-kit.ps1', 'docs/SPEC-KIT.md']) assert.ok(unpacked[`${prefix}${required}`], `Missing project dependency: ${required}`);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, zipped);
await writeFile(path.join(path.dirname(output), 'manifest.json'), JSON.stringify(manifest, null, 2));
await writeFile(`${output}.sha256`, `${hash(zipped)}  ${path.basename(output)}\n`);
console.log(JSON.stringify({ archive: output, files: Object.keys(files).length, bytes: zipped.length, sha256: hash(zipped), verified: true }, null, 2));
