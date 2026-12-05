# Bug Fix: Preserve the complete resource when delivering light edits

- **Slug**: emergency-resource-texture-loss (from current assessment/context)
- **Fixed**: 2026-10-27
- **Assessment**: ./assessment.md
- **Status**: partial

## Summary

The editor now requests a changed-files update, not a replacement vehicle resource. The previous minimal standalone resource was an inappropriate substitute for a complete original resource. This corrects delivery scope; it does not establish the live cause of white tires/interior.

## Changes

| Files | Change |
| --- | --- |
| `server/emergencyPatch.ts`, `server/emergencyLights.ts` | Compare original/output SHA256 after full independent native validation; include changed supported assets only; report omitted preserved assets and installation instructions. Validate optional API flag and retain legacy full-supplied-assets API compatibility. |
| `src/utils/emergencyLights.ts`, `src/utils/emergencyLightsClient.ts` | Version-gate patch delivery and request it for editor exports. |
| `src/components/EmergencyLightsPanel.tsx` | Explain applying the update over the complete original resource in the existing compact panel. |
| Unit/API tests and embedded native/browser verification scripts | Exercise filtering, unchanged dependencies, external light dictionaries, invalid requests, no-op/ambiguous outputs and old-server rejection. |
| `docs/EMERGENCY-LIGHTS.md`, `docs/PROJECT.md` | Document patch installation and the limits of incomplete standalone resources. |

## Local Verification

- `npm run lint`: passed.
- `npm test`: 168 passed.
- `npm run test:api`: 13 passed, including frontend build.
- Actual `Desktop/newamg` native patch: passed independent reopening and byte range/geometry audits; exactly the two YFTs included. YTD and all three supplied META files are omitted as unchanged.
- Full YTD: 195 entries; 193 original ordinary payloads/metadata unchanged against the earlier inventory. The two historical differences are the requested livery and external sheriff lamp texture, not interior/tires. The current export does not change the external dictionary.

## Deviations from Assessment

The user supplied `Desktop/newamg` again and notes missing wheels in OpenIV. This directory contains six vehicle files but no original manifest, handling file, scripts or dependencies. It is the already edited input, not evidence of a complete previously working resource. Missing wheels in a standalone viewer does not justify modifying wheel geometry or inventing textures.

## Follow-ups

White surfaces in FiveM remain unresolved without reproducing the complete running resource. Restore/preserve the original complete resource and apply only the light files. Do not claim gameplay repair from offline tests, or deploy the prior minimal standalone replacement alongside the original model.
