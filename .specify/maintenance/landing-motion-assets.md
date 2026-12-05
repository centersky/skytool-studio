# Landing motion and refreshed vehicle photos

Requested 2026-10-30: more arriving/living text and photos using exactly
`C:\Users\gajak\Desktop\rav4pz.yft` and `C:\Users\gajak\Desktop\rav4pz.ytd`.

Bounded visual maintenance of feature 012, not a new editor capability. Regenerate all
six actual screenshots through the existing import/Photoshoot capture script and verify
original SHA256 integrity. Add staggered hero words, heading/paragraph/card entrances,
rotating decorative words, restrained gradient motion and hover transitions. Respect
reduced motion, provide a pause control and suspend repeating animations off-screen.
Keep routes, original artwork and paused Livery claims unchanged. No generated photos.

Implemented: staggered hero words, scrolling heading/card entrances, rotating vision/detail/
build text, moving orange text gradient and background arcs, feature transitions and hover
feedback. Pause/resume is keyboard-accessible; repeating motion pauses outside the hero or
when the page is hidden. Reduced-motion mode disables animations and keeps content visible.
Refreshed all six JPEGs, including the UV/materials/lights screenshots. Versioned image URLs
prevent reuse of old browser-cached photos. Source hashes in provenance.json match the exact
Desktop files (YFT e5109fbd..., YTD 3ee33bdb...); originals unchanged.

Validation: lint, 182 unit tests, production build and 15 API tests passed. verify:landing
passed at 375/768/1440px with existing navigation/account checks plus normal-motion playback,
pause/resume, off-screen pause and reduced-motion disabling. Visually inspected normal-motion
desktop/mobile screenshots and refreshed model/neutral-paint capture. Evidence in
.local/landing-verification/. No new native writer or FiveM runtime validation was performed.
