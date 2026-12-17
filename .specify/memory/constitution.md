<!--
Sync Impact Report
Version: 1.0.0 -> 1.1.0 (author-approved metadata provenance on model exports)
Principles: asset fidelity; original UVs; established architecture/UI; measured validation;
bounded, traceable development. Added: environment constraints, workflow, governance.
Removed: generic scaffold examples. Deferred placeholders: none.
-->
# FiveM Livery Studio Constitution

## Core Principles

### I. Preserve Authored Vehicle Assets

Imports and exports MUST retain actual geometry, material texture references, UV channels,
bones, skeletons, collisions, windows, extras and valid LOD/fragment bindings. Unsupported
native data MUST produce a specific error before replacing the scene. Original buffers MUST
remain available. Ready-to-Paint Mode A MUST preserve authored YFT data and unrelated YTD
payloads, metadata and mips. Final model export MUST add the verified SKYTOOL provenance
mark through a bounded metadata write. Mode B MUST remain disabled until a genuine YFT writer passes independent
round-trip validation. Fake native files and silent substitution after model edits are forbidden.

### II. Derive Templates and Preview from Actual Mapping

Templates MUST use the selected texture target's real mesh topology and shader-selected UV
channel, preserving original coordinates, scale, orientation and dimensions. Clean Template
MUST draw island boundaries without internal triangulation. Missing channels MUST NOT be
invented or substituted. UV remapping requires the user's explicit request. Shared or mirrored
coordinates MUST be disclosed before promising independent edits. Texture overrides MUST
bind to exact targets, and stale loads MUST NOT repaint another material. Existing working
texture/color and surface-detail behavior MUST remain consistent with `docs/UV-TEMPLATES.md`.

### III. Extend the Established Editor

Changes MUST reuse the current React, TypeScript, Three.js and Express architecture and compact
Blender-style workspaces. Existing panels, colors, spacing, English UI labels and TypeScript
conventions MUST be preserved unless the user requests otherwise. Communication with this user
is Slovak. Layout changes MUST use the shared splitters and MUST NOT modify asset data.
Heavy imports MUST remain in workers with progress and cancellation. Idle scenes MUST avoid
repeated identical GPU renders. New frameworks or broad rewrites require a concrete task need.

### IV. Validate Claims with Relevant Evidence

Relevant changes MUST pass `npm run lint`, `npm test` and `npm run test:api`. Parser, UV,
texture binding and export fixes MUST add meaningful focused regressions. Native changes MUST
be checked on available actual vehicles and independently reopened where supported; synthetic
examples alone cannot prove native compatibility. Layout interactions MUST use `verify:layout`
when changed. Reports MUST distinguish offline checks, browser/software-WebGL checks,
OpenIV/CodeWalker GUI verification and FiveM runtime verification. Unperformed checks MUST NOT
be described as passing. Reversible cosmetic edits do not require tests that mirror markup.

### V. Keep Work Bounded, Traceable and Portable

Substantial features MUST have a bounded specification, a plan based on the existing code,
actionable tasks and recorded validation. Reported bugs MUST capture the observed symptom,
assessed cause, scoped fix and verification using the installed bug workflow. Existing documents
and code are evidence; do not invent requirements or retroactively specify the entire system.
Proceed through authorized work without introducing extra approval gates. Preserve secrets on
the server and exclude local credentials, vehicles, SDK binaries and dependencies from the
portable project archive. Include shared Spec Kit rules, skills and scripts in that archive.

## Environment and Compatibility Constraints

- Use Node.js 22.12+ or 24 LTS, npm and the existing lockfile conventions.
- Spec Kit uses the pinned Specify CLI 1.2.3, Python 3.11+ and the Codex integration.
- Windows automation uses the installed PowerShell scripts. When execution policy blocks a
  script, run a process-scoped `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ...`;
  do not change machine-wide execution policy.
- Read `AGENTS.md`, `docs/PROJECT.md` and the affected workflow documentation before changes.
- Keep browser APIs guarded in server-executed code. Optional Gemini calls MUST retain the
  deterministic local fallback; keys MUST NOT enter browser bundles, logs or archives.

## Development Workflow and Review

For a feature, use `$speckit-specify`, resolve material uncertainties with `$speckit-clarify`
when needed, then use `$speckit-plan`, `$speckit-tasks`, `$speckit-analyze`,
`$speckit-implement` and `$speckit-converge`. Keep artifacts under a bounded `specs/NNN-name/`
directory; retain completed work as historical evidence and create a new directory for a new
feature. Reconcile discoveries within the active feature before declaring it complete.

For a bug, use `$speckit-bug-assess`, `$speckit-bug-fix` and `$speckit-bug-test`, keeping a
stable slug under `.specify/bugs/`. A partial result MUST retain the specific unresolved limit.
Small maintenance changes may use concise artifacts proportional to the work; unrelated
questions do not need a feature scaffold. Do not create issues, send messages, publish, or
start another agent merely because a workflow mentions it; follow the user's authorization.

Before reporting completion, review compatibility with these principles, run the relevant
checks, and record outcomes and limitations. Refresh the portable project ZIP when requested
or when continuing the user's existing archive update instruction.

## Governance

This constitution records the project's agreed constraints; explicit user instructions and
higher-priority session instructions take precedence. `AGENTS.md` supplies detailed operational
rules and the domain documents explain current technical limitations. If they conflict, resolve
the conflict against the authorized task and keep the documents consistent without inventing
new product requirements.

Amendments MUST state their reason, preserve still-applicable rules, update the amendment date
and use semantic versioning: major for incompatible principle changes, minor for new or expanded
principles, patch for clarifications. Plans and completion reviews MUST check the applicable
principles. Generated upstream skills and templates MUST remain unedited; place project-specific
behavior in this constitution, `AGENTS.md` or supported local template overrides.

**Version**: 1.1.0 | **Ratified**: 2026-10-24 | **Last Amended**: 2026-12-15
