# Fix: Remove inaccurate generated registration

- **Status**: applied
- **Date**: 2026-10-26
- **Assessment**: [assessment.md](assessment.md)

Applied the user's authorized removal option. Deleted the Slovak number generator,
runtime plate material/controller and their dedicated fixtures/tests. Removed viewport
creation/disposal/export hooks, snapshot metadata production and Cycles registration
coverage masks. No replacement font or generated plate image remains.

Both server snapshot validation and the independent Blender reader reject retired
registration snapshots explicitly, asking for vehicle reload rather than producing an
outdated approximation. Active documentation describes removal; earlier reports are
marked historical/superseded.

The authored-atlas lamp emission correction remains. Original plate artwork/geometry,
textures, UVs, native input archives and game-generated registrations are unchanged.
Browser regression now requires absent generated numbers, preserves native/geometry
fingerprints and checks the lamp atlas before and after photographic capture.

No 1:1 replacement plate rendering is claimed. Native export, vehicle geometry and
other studio workflows were not rewritten.
