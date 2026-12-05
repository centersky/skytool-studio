# Implementation Plan: Skytool landing
Date: 2026-10-30. Spec: [spec.md](spec.md)
## Summary
Add a separate public React page; lazy-load the unchanged editor at /app.
## Technical Context
Existing React 19, TypeScript, Vite/Express, Tailwind/Lucide and current fonts. No new dependencies or database entities. Scope: landing, entry routing, account bridge and screenshots.
## Constitution Check
All five principles pass before and after design: no native modifications; original artwork retained; existing editor reused; honest claims and actual screenshots; scoped validation. Existing ignore rules cover secrets/builds/local vehicles. No publishing.
## Project Structure
src/main.tsx route selection; src/components/LandingPage.tsx and src/landing.css; existing StudioCredits provider exposes status/open hook; public/assets/landing screenshots; scripts/capture-landing.ts and verify-landing.ts. Existing verification default URLs move to /app. Auth callback and Checkout return URLs stay compatible through entry routing.
## Design
Landing root /; /pricing same page focused pricing; /login dedicated availability-aware account view using existing OIDC login; /app existing editor. Legacy studioCheckout query opens editor wallet. Auth callback retains / and returns to the signed-in landing account. Do not add a public prices endpoint: signed-in visitors load existing protected packages, visitors see sign-in CTA, disabled billing clearly says unavailable. No hardcoded paid package prices.
Capture actual imported vehicle screenshot and aligned photo viewport frames with authored livery paint maps off/on, explicitly labelled. No generated artwork, no vehicle files in public. Reduced-motion-aware CSS, native range input, semantic FAQ details and focusable anchors. Lazy-load editor so landing never initializes Three.js.
## Validation
Lint, unit and API checks; browser navigation, status/error/auth fixtures, range endpoints/keyboard, FAQ, screenshots at 375/768/1440; editor shell smoke at /app. No native writer or payment changes.
