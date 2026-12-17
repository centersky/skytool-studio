# Livery native flank fix

- Date: 2026-12-11
- Status: applied
- Assessment: [assessment.md](assessment.md)

The V1 baker distinguishes independent texels from shared or tiled texels across the authored UV triangle stream. Small intersections no longer veto whole islands or panels. Same-panel overlapping exterior faces allow graphics where their viewer-space projections agree. Conflicting surfaces preserve source artwork or receive only a shared base color as appropriate. Lettering searches the outward-facing projection for a region that fits the full word. A geometric end-detail filter protects the original registration patches baked into the Riot body atlas.

The server uses a client-side abort deadline for Gemini. Recognition was tested with Gemini 3.5 Flash and concept design with Gemini 3.8 Flash. The browser allows a manual identity correction while recognition is waiting. The offline generator reads common English and Slovak color names and preserves quoted lettering.
