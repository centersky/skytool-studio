# Bug Assessment: Recolored emergency lights differ in shade and brightness

- **Slug**: emergency-shade-match (generated from the current request)
- **Created**: 2026-10-25
- **Source**: User's confirmed FiveM runtime feedback
- **Verdict**: valid
- **Severity**: medium

## Symptom and Evidence

The latest RAV4 resource loads in FiveM and genuinely changes both emergency lamps and
lens glass. The user confirms this works, but asks the editor to produce matching color
and brightness on both sides. Clarification: preserve the existing alternating flash
pattern; do not synchronize flash sequences.

The original native elektra_lsn has dominant blue #2151DE and red #E60010. The existing
writer instead applies canonical #0000FF multiplied by source maximum RGB/255. That
neither copies the authored blue hue nor equalizes brightness. Separate flare textures
also differ: original blue zablesk is #00319C while red zablesk_cerv is #8C0C00. All
RAV4 siren intensity tokens already equal 0.50000000. Sequencers differ intentionally.

## Remediation Contract

1. Add a default-on Match shade and brightness choice to Emergency Lights. Keep the
   existing preserve-shading behavior available when disabled. Preview and export use
   exactly the same operation and authoritative original reference colors.
2. Derive bounded, deterministic representative RGB references from original visible
   pixels. Prefer a sufficiently represented bright target color in the same exact
   original texture, without naming vehicle/texture substrings. Quantize histogram keys
   to cap memory; retain the reference's RGB and source identity for reports.
3. For a texture lacking the target family, accept a peer reference only from verified
   emergency users sharing a canonical siren bone and the same format/dimensions/mips.
   Conflicting peer references are ambiguous: use the requested color and report fallback.
4. In matching mode normalize selected source-color RGB and existing chromatic target
   RGB to the same reference; otherwise the two original shades could still disagree.
   Preserve alpha, indices, unrelated families/textures, native dimensions and metadata.
   Disclose that matching flattens RGB shade variation in the affected colored regions.
   Unselected neutral white/black pixels are never pulled into this operation.
5. Compose all explicit family edits from immutable originals. Explicit source-family
   choices override implicit target normalization; never cascade or overlap writes.
6. Keep geometry, YFT, META intensity/BPM/sequencers and other behavior unchanged. Report
   RGB565 quantization and mixed-color/tail limits; never promise identical perceived
   game illumination across arbitrary shaders or external controllers.
7. Test byte preservation, histogram bounds, reference/fallback choice, darker/brighter
   source matching, per-family composition, preview/native equality and real RAV4+AMG.
   Run lint/unit/API and actual browser checks. Package a separate matched RAV4 resource
   from the preserved original data, with backup and the previously working manifest.

## Files in Scope

Emergency color helpers/tests, server emergency detection/export, client request schema,
App/Viewport/Panel wiring, focused native/browser verification scripts and relevant docs.
No new framework/dependency, shader/UV/topology writer or flash-sequence modification.

## Risks and Validation

Existing blue RGB regions in a shared texture are deliberately normalized too and their
users remain listed/acknowledged. Detailed chromatic shading is flattened by this mode;
the old shading-preserving mode remains available. Exact equality in decoded single-color
RAV4 bar regions is required, with every alpha/index byte, unselected family and metadata
token unchanged. Original runtime success is user-confirmed; the new match requires a
fresh game check after offline/browser validation. Hooks are empty; no extra agent/gate.
