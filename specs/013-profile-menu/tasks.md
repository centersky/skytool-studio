# Tasks
## Foundation
- [X] T001 Inspect account capabilities and document scope in specs/013-profile-menu/.
## US1
- [X] T002 Implement account loading, polling, cancellation and accessible dropdown in src/components/StudioProfileMenu.tsx.
## US2
- [X] T003 Wire history in src/components/StudioCredits.tsx and logout through original API.
## US3
- [X] T004 Pass live project/import/layout callbacks from src/App.tsx via StudioWorkspaceHeader.tsx.
## Validation
- [X] T005 Verify profile interactions with scripts/verify-profile.ts and required checks; record docs/PROJECT.md limitations and validation.
Dependencies: T001 -> T002 -> T003/T004 -> T005. No agents or publication.

## User-approved account persistence
- [X] T006 Add authenticated project CRUD, ownership/quota/version checks and audits in server/credits/projects.ts and schema.sql.
- [X] T007 Add lossless archive codec and snapshot save/restore to App.tsx, plus AccountProjects.tsx controls.
- [X] T008 Verify actual vehicle round-trip and PostgreSQL authorization; record limits and migration requirements.
