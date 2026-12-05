# Tasks: Skytool landing
## Phase 1: Setup
- [X] T001 Record scope, contracts and feature availability in specs/012-skytool-landing/.
## Phase 2: Foundation
- [X] T002 Add entry routes and lazy editor in src/main.tsx; keep auth/Checkout returns working via StudioCredits.tsx and existing auth return routes.
## Phase 3: US1 Discover (P1)
Independent check: launch original Cube editor from responsive homepage.
- [X] T003 [US1] Capture actual editor and viewport assets with scripts/capture-landing.ts into public/assets/landing/.
- [X] T004 [US1] Build sections, navigation, responsive styling, feature states and FAQ in src/components/LandingPage.tsx and src/landing.css.
## Phase 4: US3 Pricing/account (P1)
Independent check: disabled/enabled/error/login and wallet routes.
- [X] T005 [US3] Wire status, protected packages, real login and wallet using existing StudioCredits provider in src/components/LandingPage.tsx.
## Phase 5: US2 Compare (P2)
Independent check: both aligned captures exposed with pointer and keyboard.
- [X] T006 [US2] Implement accessible comparison and explicit imported-artwork disclosure in src/components/LandingPage.tsx.
## Phase 6: Polish
- [X] T007 Add scripts/verify-landing.ts; adapt existing editor verification defaults for /app and run required checks.
- [X] T008 Record evidence, image provenance, limitations and convergence in specs/012-skytool-landing/validation.md and docs/PROJECT.md.
## Dependencies and strategy
T001 -> T002 -> T003/T004 -> T005 -> T006 -> T007 -> T008. CSS and asset capture can proceed independently after route setup; all code edits sequential in this session. Deliver discovery first, account and comparison next, then verify. No deployment.
