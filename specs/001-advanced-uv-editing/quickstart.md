# Validation guide

Import actual YFT/YTD (and its real hi companion if available). Record the original template.
Open Edit Template. Click a supported surface in 3D, drag its UV island, cancel and compare
the exact live GPU UV buffer. Repeat with move/rotate/scale and save. Try a shared-vertex or
unsupported surface and confirm a precise rejection. Add a supported missing paint surface.
Confirm atomic rejection, real 3D/template update and revert.
Export the edited package, independently reopen it and compare material references and UVs.
Check all untouched raw resource bytes, skeletons, geometry counts and YTD inventory hashes.

Run `npm run lint`, `npm test`, `npm run test:api`, relevant native/browser verification and
`npm run package:project`. Record exact outcomes in validation.md. External OpenIV/FiveM
tests remain not-run unless those applications are actually exercised.
