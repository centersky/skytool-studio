# Livery native flank verification

- Date: 2026-12-11
- Result: verified locally
- Fix: [fix.md](fix.md)

| Check | Result |
| --- | --- |
| `npm run lint`, `npm test` | Passed. 239 unit regressions including a partially shared flank atlas and a plate attached to a bumper. |
| `npm run test:api` | Production build and 21 API tests passed. |
| `scripts/verify-livery-v1.ts` with Riot YFT and YTD | Both live Gemini operations succeeded. Three real viewport views identified the model as a Volkswagen Crafter van. Gemini supplied three distinct concepts. Preview and Cancel preserve the committed artwork. Apply kept the exact second preview. |
| Matched browser captures | The first concept visibly changed 102,045 pixels on the left view and 125,112 on the right, using a per-channel threshold of 35. Both images show upright lettering. Screenshots of the other variants were inspected. |
| Browser PNG export | Original 2048 × 2048 size. Both sampled registration interiors, totaling 448,800 pixels, matched every source RGBA byte. |
| Browser Ready-to-Paint ZIP | Export produced a native YTD and CodeWalker.Core independently reopened it. The supplied YFT was byte-identical. |
| Škoda Kodiaq supplementary check | Native import and coverage analysis admit the two flanks. |

To repeat on the matching Riot fixture, run the dev server with the native exporter configured. Run `npx tsx scripts/verify-livery-v1.ts riot.yft riot.ytd` with `VERIFY_LIVERY_FLANKS=1`, `VERIFY_LIVERY_RIOT_PLATES=1`, `VERIFY_LIVERY_NATIVE=1` and `VERIFY_LIVERY_REQUIRE_GEMINI=1`. Set `VERIFY_LIVERY_SCREENSHOT_DIR` to capture matching frames and the export.

This confirms local browser rendering and independent native reopening. FiveM runtime and OpenIV GUI tests were outside this verification.
