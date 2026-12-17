import { strToU8 } from 'fflate';

export function deriveFiveMResourceName(activeModel: string): string {
  const base = activeModel
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/_hi\.yft$/i, '')
    .replace(/\.yft$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');
  return base || 'skytool_vehicle';
}

const META_LOAD_ORDER: Array<{ pattern: RegExp; dataFile: string; order: number }> = [
  { pattern: /(?:^|[_-])handling\.meta$/i, dataFile: 'HANDLING_FILE', order: 1 },
  { pattern: /(?:^|[_-])vehicles\.meta$/i, dataFile: 'VEHICLE_METADATA_FILE', order: 2 },
  { pattern: /(?:^|[_-])carcols\.meta$/i, dataFile: 'CARCOLS_FILE', order: 3 },
  { pattern: /(?:^|[_-])carvariations\.meta$/i, dataFile: 'VEHICLE_VARIATION_FILE', order: 4 },
  { pattern: /(?:^|[_-])vehiclelayouts\.meta$/i, dataFile: 'VEHICLE_LAYOUTS_FILE', order: 5 },
  { pattern: /(?:^|[_-])dlctext\.meta$/i, dataFile: 'TEXTFILE_METAFILE', order: 6 },
  { pattern: /(?:^|[_-])contentunlocks\.meta$/i, dataFile: 'CONTENT_UNLOCKING_META_FILE', order: 7 },
];

export function resolveFiveMDataFileType(metaFileName: string): string | null {
  const clean = metaFileName.replace(/^.*[\\/]/, '');
  for (const rule of META_LOAD_ORDER) {
    if (rule.pattern.test(clean)) return rule.dataFile;
  }
  return null;
}

function metaSortOrder(metaFileName: string): number {
  const clean = metaFileName.replace(/^.*[\\/]/, '');
  for (const rule of META_LOAD_ORDER) {
    if (rule.pattern.test(clean)) return rule.order;
  }
  return 99;
}

function escapeLuaString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildFiveMManifest(metaFileNames: string[]): string {
  const seen = new Set<string>();
  const uniqueMeta: string[] = [];
  for (const raw of metaFileNames) {
    const clean = raw.replace(/^.*[\\/]/, '').trim();
    if (!clean || !/\.meta$/i.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueMeta.push(clean);
  }
  uniqueMeta.sort((a, b) => {
    const orderDiff = metaSortOrder(a) - metaSortOrder(b);
    return orderDiff !== 0 ? orderDiff : a.localeCompare(b);
  });

  const lines: string[] = [
    "fx_version 'cerulean'",
    "game 'gta5'",
  ];

  if (uniqueMeta.length > 0) {
    lines.push('');
    lines.push('files {');
    for (const file of uniqueMeta) {
      lines.push(`  '${escapeLuaString(file)}',`);
    }
    lines.push('}');
    lines.push('');
    for (const file of uniqueMeta) {
      const dataFile = resolveFiveMDataFileType(file);
      if (dataFile) {
        lines.push(`data_file '${dataFile}' '${escapeLuaString(file)}'`);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

export interface PackagedFiveMResource {
  resourceName: string;
  entries: Record<string, Uint8Array>;
  manifestPath: string;
  streamAssets: string[];
  metaAssets: string[];
}

export function packageFiveMResourceEntries(
  activeModelOrResourceName: string,
  assets: Iterable<[string, Uint8Array]>,
  extras: Record<string, Uint8Array> = {},
  options: { fillMissingHighDetailModel?: boolean } = {}
): PackagedFiveMResource {
  const resourceName = deriveFiveMResourceName(activeModelOrResourceName);
  const entries: Record<string, Uint8Array> = {};
  const streamAssets: string[] = [];
  const metaAssets: string[] = [];
  const streamLower = new Set<string>();
  const baseYfts: Array<{ name: string; bytes: Uint8Array }> = [];

  for (const [rawName, bytes] of assets) {
    const name = rawName.replace(/^.*[\\/]/, '');
    if (/\.(yft|ytd)$/i.test(name)) {
      entries[`${resourceName}/stream/${name}`] = bytes;
      streamAssets.push(name);
      streamLower.add(name.toLowerCase());
      if (/\.yft$/i.test(name) && !/_hi\.yft$/i.test(name)) {
        baseYfts.push({ name, bytes });
      }
    } else if (/\.meta$/i.test(name)) {
      entries[`${resourceName}/${name}`] = bytes;
      metaAssets.push(name);
    } else {
      entries[`${resourceName}/${name}`] = bytes;
    }
  }

  for (const base of options.fillMissingHighDetailModel === false ? [] : baseYfts) {
    const hiName = base.name.replace(/\.yft$/i, '_hi.yft');
    if (!streamLower.has(hiName.toLowerCase())) {
      entries[`${resourceName}/stream/${hiName}`] = base.bytes;
      streamAssets.push(hiName);
      streamLower.add(hiName.toLowerCase());
    }
  }

  const manifestPath = `${resourceName}/fxmanifest.lua`;
  entries[manifestPath] = strToU8(buildFiveMManifest(metaAssets));

  for (const [extraName, bytes] of Object.entries(extras)) {
    const clean = extraName.replace(/^.*[\\/]/, '');
    if (clean) {
      entries[`${resourceName}/${clean}`] = bytes;
    }
  }

  return {
    resourceName,
    entries,
    manifestPath,
    streamAssets,
    metaAssets,
  };
}
