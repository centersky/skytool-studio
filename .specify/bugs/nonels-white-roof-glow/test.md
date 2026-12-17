# Verification

- Reproduced the white roof halo on the exact Kia Handlová YFT pair and Hyundai lightbar from the preceding export. Only the three roof-only extras were selected. The steady preview at 2× produced 12 white glows and 3 white point lights.
- Exported through the Convert panel. The three active META slots contain ARGB `0xFF0000FF`, and the packaged YTD has the exact SHA-256 of the supplied Kia dictionary.
- Reimported the complete downloaded resource in Skytool. At the same brightness, all 12 roof glows and three point lights reported blue. Switching to Flashing changed the number of active roof glows over time. The reimport had no browser or shader errors.
- Repeated Convert & preview from a fresh import of the unconverted vehicle. The live route returned HTTP 200, with the same blue light and flashing results.
- TypeScript lint and the production build passed. All 253 unit tests and 22 API tests passed. The added playback regression covers mixed authored red and neutral LEDs on a single emissive map.
- FiveM runtime playback was outside these browser and API checks.
