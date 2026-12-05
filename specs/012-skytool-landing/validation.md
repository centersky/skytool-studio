# Validation — Skytool landing

Completed 2026-10-30.

## Scope and analysis

Six functional requirements, three success criteria and all three user stories are covered
by eight tasks. Pre-implementation cross-artifact review: no ambiguity, duplication,
unmapped task or constitution conflict. Requirements checklist: 4/4 passed. No extension
hooks are registered. Existing React/Express application, auth and payment backend retained.

## Evidence

- `npm run lint`: passed.
- `npm test`: 182 passed.
- `npm run test:api`: build and 15 tests passed, including production /app, /pricing,
  /login, legacy Checkout-return links and actual JPEG serving.
- `npm run verify:landing`: passed on Edge, 1440/768/375px. No horizontal overflow;
  keyboard and pointer comparison endpoints; feature tabs; FAQ; mobile menu/Escape;
  disabled accounts, enabled login/package fixtures and failed status recovery guidance;
  actual images loaded; no eager App/Viewport request; real /app opens five workspaces;
  old Checkout return opens original wallet. No page errors.
- `npm run verify:studio-shell`: passed isolated production branding, deferred GLTF,
  actual fixture import/export and panel checks at /app.
- `npm run verify:credits:browser`: passed isolated production wallet/admin/package/
  refund/history fixtures. Quote flow remains intentionally skipped with paused Livery.
- `VERIFY_OUTPUT_DIR=.local/landing-layout npm run verify:layout`: passed drag,
  keyboard, reflow, persistence/reset, narrow layout and renderer dimensions.
- Visual inspection: desktop/mobile hero, comparison and pricing screenshots in
  `.local/landing-verification/`; actual vehicle screenshot and neutral-paint before frame.
- Actual RAV4 captures regenerated using `scripts/capture-landing.ts`. Source files SHA256
  unchanged. All six JPEGs are actual app captures; before temporarily disables only
  livery paint diffuse maps in the isolated capture browser. No source vehicle distributed.

## Corrections during verification

Clipped the decorative hero orbit to prevent scroll-width overflow. Captures initially
looked for a separate decal shader; this vehicle has baked livery paint, so the final
capture uses actual material classification and disables its diffuse artwork maps only.
Added a scene-readiness check for capture and explicit account service failure messages.
Old screenshots advertising a Livery workspace were not reused. Existing verification
scripts now target /app; auth and Stripe server URLs were not changed.

## Limits

Not published. No live OIDC, Stripe payments/refunds, PostgreSQL, FiveM runtime, native
writer or new Cycles render tests in this feature. Enabled accounts/packages exercised
through isolated browser fixtures; local server has billing disabled. Landing does not
claim generated livery support or unlimited native export compatibility. Existing editor
bundle size warning remains; homepage defers that bundle.

## Final implementation review

FR-001/003/004/006: LandingPage and scoped CSS, routes, status-driven cards, paused tab,
keyboard controls and responsive checks. FR-002: capture script, provenance and actual
comparison. FR-005: lazy original App, original Credits provider and legacy return query,
production shell and layout regression checks. All three success criteria evidenced.
