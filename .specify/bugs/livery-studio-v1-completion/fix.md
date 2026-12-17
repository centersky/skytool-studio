# Livery Studio V1 fix

- Date: 2026-12-11
- Status: applied
- Assessment: [assessment.md](assessment.md)

The browser now displays the draft separately from the committed texture. Cancel discards it. Apply commits the decoded image and updates the exact texture entry so the artwork can be selected again. Target changes, scene replacement and leaving Livery invalidate pending work. The original source buffers remain available for native export.

V1 uses the existing UV topology and material sampler. It checks repeat-wrapped overlap, preserves source RGBA around rejected regions and keeps decal alpha outside new artwork. The API validates the three image payloads, constrains generated elements to verified panels, and falls back when Gemini is unavailable or returns invalid data. The build reuses the project’s existing comparison images.
