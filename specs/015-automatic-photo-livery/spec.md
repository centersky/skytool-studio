# Automatic photo livery

## User stories

1. Import an original YFT and its YTD, add vehicle photos, and run photo reconstruction without marking points or naming parts. Skytool aligns usable views and shows an independently verified result.
2. Transfer observed graphics to paint and glass. Each glass graphic reads correctly from outside, even when the source windows share pixels, when the native vertex data permits an independent atlas region.
3. Keep the current vehicle while processing and offer a reversible preview and a downloadable YFT/YTD update. Explain which views and surfaces could be used.

## Requirements

- FR-01 Match photo landmarks to visible points on the actual imported mesh and verify the estimated camera before using it.
- FR-02 Transfer only marked graphic colors to that view's visible paint or glass through authored UVs. Preserve plates, equipment, unrelated entries and original data.
- FR-03 Use independent window regions only when existing native vertices can be reassigned securely and verified on reopening. Preserve embedded or ambiguous targets and report the limitation.
- FR-04 Use asset metadata and geometry independently of vehicle names. Reject unsupported models, omitted source dictionaries, unusable views, and missing material mappings with specific feedback.
- FR-05 Retain the current editor until the result is validated. Preserve the existing text-to-concepts workflow.

## Success criteria

- Recover a known camera from geometric landmarks, reject invalid matches, and project color without painting occluded material.
- Verify a native round trip on the Hyundai fixture and exercise a different supported geometry or an explicit incompatibility on a second real model.
- Show accurate operation and provider status, including quota rejection. Record the scope of any controlled AI fixture used in verification.
