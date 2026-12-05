# Feature Specification: Skytool landing page

Created: 2026-10-30. Status: Implemented and validated.

## User Scenarios & Testing

### US1 — Discover and launch (P1)
Visitors understand the actual editor through premium automotive visuals and launch it.
Acceptance: homepage shows the requested hero, real editor preview, five feature descriptions,
Import/Customize/Export workflow, FAQ and footer; Launch App opens the existing editor.

### US2 — Compare artwork (P2)
Visitors drag or use keyboard controls to compare the same vehicle with and without its
authored livery. Acceptance: aligned actual viewport captures reveal both endpoints;
caption discloses this is imported artwork, not AI generation.

### US3 — Understand pricing and sign in (P1)
Visitors access real account and credit tools without invented prices or false availability.
Acceptance: disabled, enabled, signed-in and unavailable-service states are truthful;
login leads to configured authentication or a clear unavailable state, pricing leads to
the pricing section and wallet. Returning Checkout links still reach the wallet.

### Edge Cases
Mobile widths, keyboard-only interaction, reduced motion, disabled billing, failed status
request, paused Livery Studio, direct app links, auth and payment returns.

## Requirements
- FR-001: Dark orange-accented responsive homepage with all requested sections and Skytool logo.
- FR-002: Real editor screenshots and accessible before/after comparison of imported artwork.
- FR-003: Launch, login and pricing links resolve to existing functional destinations.
- FR-004: Livery generation is explicitly paused; bounded native export and renderer limitations disclosed.
- FR-005: Existing editor, scene behavior and credit authorization remain intact; no new payment system.
- FR-006: Keyboard access, visible focus, reduced-motion support and no horizontal overflow at 375px.

## Success Criteria
- SC-001: All navigation and comparison controls work at 375, 768 and 1440px.
- SC-002: No fictional prices, testimonials, usage counts or generated editor screenshots.
- SC-003: Existing editor launches with its default Cube and all five available workspaces.

## Assumptions
Homepage becomes the public root; editor moves to /app. The comparison demonstrates an
existing imported livery, never unimplemented automatic placement. Hosting/publication and
provider credentials are outside this local implementation.
