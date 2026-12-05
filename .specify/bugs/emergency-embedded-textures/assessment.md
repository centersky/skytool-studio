# Bug Assessment: Embedded YFT lamps remain red behind a blue preview

- **Slug**: emergency-embedded-textures (resolved from the reported vehicle/context)
- **Created**: 2026-10-26
- **Source**: user report and `Desktop/newamg`, exported 2026-10-26
- **Verdict**: valid
- **Severity**: high

## Report and reproduction

The user recolored all red emergency lights blue; the editor flashed blue, but FiveM still showed a red roof light and grille light. `newamg` is the already exported vehicle. The downloaded export report records one external YTD `sheriff_lights` change and unchanged YFTs. Both supplied YFTs contain three embedded textures, independently read with CodeWalker.Core. Embedded `gta_police2_generic_lightbar_e` has 8192 visible red texels; embedded `sheriff_lights` has 19947. Their external YTD counterparts are blue (bar: no red; sheriff: only 51 compressed mixed-edge red texels). Embedded glass also retains 2476 red texels. Screenshot `Snímka obrazovky 2026-10-26 214836.png` confirms both locations in FiveM.

## Root cause

High confidence: emergency inspection treats name-matched external YTD textures as owners even when the shader group's embedded dictionary supplies that same name. It has no embedded dictionary inventory/writer. The importer and live playback can show external/META blue despite immutable embedded red. Texture-reference `embedded` checks only the parameter object's type, missing dictionary-local TextureBase references. The bar is additionally blocked by an exact specular reuse and bounded `vehicle_lights` lens shader.

## Proposed remediation / files likely to change

- Extend the independent native inspector with explicit shader-group embedded dictionary ownership, exact texture descriptors and original hashes. Version the emergency capability; coordinate setup/start/server checks.
- Resolve each sampler through its original shader group before external dictionaries; expose base/hi embedded targets separately. Permit only supported RGB endpoint writes inside these original textures, with full-resource allowlists, metadata/geometry/skeleton/UV preservation and independent reopening. Never serialize YFT, allocate shaders or change packed vertex IDs.
- Permit bounded `vehicle_lights` lens users and specular reuse only when the same shader's original diffuse binding proves a color-texture reuse; preserve protection of unrelated spec/normal/paint users.
- Use the actual resolved embedded pixels for emergency surface previews and textured emission. META controls timing/coronas, and must not conceal authored surface colors. Make unresolved/missing bindings visible in the compact UI.
- Add focused ownership/alias/protected sampler/playback regressions and an actual AMG export verifier covering both models, all embedded textures and external dictionaries.
- Update emergency docs, project limits and this bug's fix/test reports. Produce a separate corrected AMG export with originals backed up/preserved.

## Risks and validation

Do not infer embedded ownership by texture basename across shader groups. Duplicate names/aliased buffers/unsupported formats fail closed. All native non-RGB bytes must remain identical, both base/hi reopen and original geometry/UV fingerprints match. Run lint, unit/API checks, actual AMG and existing RAV4 regression, and browser preview/export checks. FiveM runtime remains a user check; no offline test may claim game verification.
