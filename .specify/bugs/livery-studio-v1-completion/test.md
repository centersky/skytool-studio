# Livery Studio V1 verification

- Date: 2026-12-11
- Result: verified locally
- Fix: [fix.md](fix.md)

| Check | Result |
| --- | --- |
| `npm run lint` and `npm test` | Passed. 237 unit regressions. |
| `npm run test:api` | Production build and 21 API tests passed. Gemini request shape, structured response handling and outage fallback were tested with a mock provider. |
| `npm run test:credits` | 26 tests passed against an isolated PostgreSQL 17 database. |
| `verify:workspaces`, `verify:landing`, `verify:layout`, `verify:studio-shell`, `verify:credits:browser` | Passed in Edge. Credits browser suite used account and payment fixtures. |
| `npx tsx scripts/verify-livery-v1.ts <YFT/YTD paths>` | Passed with a native Škoda Kodiaq base/hi/YTD set and a native Riot YFT/YTD set. The test uses a running development server via `STUDIO_URL` and the local fallback. |

The browser check confirms three distinct 640×400 view captures, manual correction of identity, three concepts, and a visible change to the vehicle texture at the original dimensions. Preview leaves the project snapshot unchanged. Cancel restores the original texture or last applied texture pixel-for-pixel. Apply preserves the displayed preview exactly. Leaving Livery or replacing the scene clears the draft. SHA-256 checks cover geometry, authored UVs, the imported archives in memory and the source files on disk.

Projection regressions cover rotated door UVs, upright text on a mirrored UV shell, repeat aliasing, preservation of rejected pixels and non-square dimensions. The Kodiaq admits the hood and rejects the remaining tested panels. The Riot admits the front bumper and rejects the remaining tested panels.

Live Gemini recognition accuracy and FiveM runtime behavior were outside these local checks. The production build emits the existing Vite chunk-size warning.
