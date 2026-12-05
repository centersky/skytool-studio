export interface EmergencyAssetDigest { name: string; originalSha256: string; outputSha256: string }

/** Apply a light update over the original resource; never replace its unedited dependencies. */
export function selectEmergencyPatchAssets(assets: EmergencyAssetDigest[]) {
  if (new Set(assets.map(asset => asset.name.toLowerCase())).size !== assets.length) throw new Error('Ambiguous light update asset names.');
  const includedAssets = assets.filter(asset => asset.originalSha256 !== asset.outputSha256).map(asset => asset.name);
  const preservedAssets = assets.filter(asset => asset.originalSha256 === asset.outputSha256).map(asset => asset.name);
  if (!includedAssets.length) throw new Error('No supported light bytes changed. The original resource was not replaced.');
  if (includedAssets.some(name => !/\.(yft|ytd|meta)$/i.test(name))) throw new Error('Unsupported light update asset type.');
  return { mode: 'light_update_patch' as const, includedAssets, preservedAssets };
}

export const EMERGENCY_PATCH_INSTRUCTIONS = `LIGHT UPDATE — APPLY OVER YOUR COMPLETE ORIGINAL VEHICLE RESOURCE

This ZIP contains only files with real light edits and their validation report.
It is not a complete replacement FiveM resource. It does not contain a new fxmanifest.

Back up and stop the original vehicle resource. Copy each included YFT/YTD into its
existing stream location, and any included META over its existing matching file.
Keep every other original texture dictionary, handling file, manifest, script and
dependency in place. Restart the resource/server and reconnect FiveM.

If you previously installed a minimal standalone replacement resource, restore your
complete original resource first, disable the replacement, then apply this update.
Do not run two resources which stream the same model names at the same time.

preservedAssets in emergency-lights-report.json lists original files deliberately
omitted because they did not change. Unchanged YTD files must remain in your resource;
do not delete them because they are absent from this update.

Offline native reopening is not FiveM gameplay verification.
`;
