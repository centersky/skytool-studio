# Bug Assessment: Emergency color export leaves visible red lamps unchanged

- **Slug**: emergency-visible-colors (chosen from the user's report)
- **Created**: 2026-10-24
- **Source**: User's real FiveM screenshot and supplied Desktop/rav4pz resource
- **Verdict**: valid
- **Severity**: high

## Symptom and Evidence

The user changed all red siren colors to blue, exported and tested the vehicle in FiveM.
The lightbar still has a red half. The actual export report lists four siren_meta_color
changes, identical YFT hashes and identical YTD hashes. carcols now has blue slots 1–8,
while independently decoded elektra_lsn still contains red lens/LED pixels. That exact
native diffuse texture is shared by siren7/siren8 emitters, localized interior2 housing
meshes and a localized vehglass cover. The former generic protected-user rule blocked it.
Other emergency assemblies use zablesk_cerv, emmisives pack, hide_a_blast and localized
grille housing textures. red_glass belongs to rear vehicle lamps, not this emergency bar.

## Root Cause

The implementation confused configuration/corona colors with visible texture appearance.
It exposed generic Siren rows and recolored preview mesh materials for META-only edits,
although the saved META could not replace colored YTD lens pixels. Tests proved token
replacement and previews rather than the user's actual visible native texture outcome.

## Remediation Contract

1. Clearly label configuration/corona edits, stop overriding actual mesh appearance for
   META/native-emitter-only edits, and report their limited effect in exported reports.
2. Detect original diffuse appearance targets from exact independent shader references
   and actual native indexed Float3 geometry near canonical emergency emitters. Only
   explicitly supported localized emergency assemblies can include existing lens/housing
   glass/interior2/mesh/badge users; paint, normal/specular, distant ordinary lamps, unknown
   users and aliased payloads stay blocked. This is an explicit emergency appearance path,
   not a relaxation of solid surface paint or material/UV classification rules.
3. Expose original color families in supported appearance textures. Select red appearance
   plus red corona fields with a beginner-friendly action. Shared scopes list all users
   and require acknowledgement. Change only matching original RGB colors; preserve blue,
   neutral pixels, alpha, indices, mip layouts and unrelated dictionary payloads.
4. Replay multiple color-family edits from immutable originals, merge only approved ranges,
   independently reopen and compare exact expected payload hashes. Preview the same bytes,
   merge per texture and preserve actual material transparency/emission behavior.
5. Support bounded sampled previews for large raw textures without changing native dimensions.
6. Add focused color-family, scope, composition and honest-preview regressions; validate
   the actual supplied RAV4 and existing AMG, run lint/unit/API/browser checks.
7. Back up and repair the explicitly supplied RAV4 desktop resource and provide a ZIP with
   its original manifest/META/base/hi files and genuinely changed emergency YTD RGB data.
   Do not modify the live server or claim another FiveM runtime test was performed.

## Files in Scope

src/utils/emergencyLights.ts, new small appearance/scope helpers and tests;
server/emergencyLights.ts; src/three/emergencyLights.ts and tests;
src/components/EmergencyLightsPanel.tsx; src/App.tsx; relevant verification scripts/docs.
No new framework/dependency, native topology, shader allocation or UV modification.
Private repairs/backups stay under .local and the user's explicitly supplied RAV4 artifact.

## Validation and Risks

Fail first on META-only surface preview and red/blue/white texture fixture preservation.
On real RAV4, require decoded red appearance pixels to disappear from the selected shared
light assembly textures, with blue/white/alpha and unrelated dictionaries/geometry unchanged.
Keep standard rear lamps protected. Independent native reopening is mandatory. Actual FiveM
behavior after the new repair still needs user verification; the screenshot validates the
original failure only. Large native files/software rendering are bounded but can be slow.

No unresolved requirements. Existing Spec Kit hooks are empty; no extra agents or approval gates.
