# Bug Verification: Light-only update delivery

- **Slug**: emergency-resource-texture-loss (from current fix/context)
- **Verified**: 2026-10-27
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial

## Summary

Patch delivery is verified through the editor and independent native reopening on the actual supplied AMG. The reported white surfaces in FiveM were not reproduced locally and are not claimed repaired. The previous standalone workaround must not replace the complete original resource.

## Checks Performed

| Check | Command / action | Result |
| --- | --- | --- |
| TypeScript | `npm run lint` | pass |
| Unit regressions | `npm test` | pass: 168 |
| Frontend build and API | `npm run test:api` | pass: 13 |
| Actual AMG native patch | `EMERGENCY_PATCH_ONLY=1`, `node --import tsx scripts/verify-emergency-embedded.ts C:/Users/gajak/Desktop/newamg` | pass |
| Actual AMG editor export | `node --import tsx scripts/verify-emergency-embedded-browser.ts C:/Users/gajak/Desktop/newamg` against isolated latest server | pass |
| OpenIV GUI / CodeWalker GUI | Not run | not-run |
| FiveM white surface reproduction | Complete running server resource unavailable | not-run |

Native verification reconstructs the full input plus the patch, independently reopens it, checks geometry/UV/skeleton/texture references and all bytes outside approved RGB ranges. Exactly both original supplied YFTs are in the patch; external YTD and three META files remain byte-identical and are omitted. Embedded edits preserve texture metadata, block indices and alpha.

Browser verification imports authored META, compares embedded baseline pixels with actual native sources, checks live colors against the native operation, exports a changed-files ZIP, and resets to exact original pixels. No browser errors. Original flash configuration is preserved; software WebGL is not gameplay verification.

Evidence: `.local/amg-texture-loss/{lint,unit,api,native,browser}.log`, `native-patch/validation.json`, `browser/report.json` and `browser/matched-blue.png`.

## Residual Risks / Recommendation

Keep this bug open for FiveM verification of white interior/tires. The input folder has no original manifest/handling/dependencies. The last delivered YTD is identical to it; ordinary texture payloads were not recolored. Restoring the complete original resource rather than the earlier minimal replacement is required to evaluate loading behavior. Do not fabricate texture/wheel replacements or roll back current livery artwork. The new patch changes the same verified beacon bytes as the prior output; it does not claim a new pixel fix for the white surfaces.

No Spec Kit extension hooks are registered (`hooks: {}`).
