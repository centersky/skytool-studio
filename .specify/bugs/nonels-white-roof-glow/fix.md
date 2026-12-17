# Apply the configured color to neutral LEDs

Skytool's live playback now uses the configured Non-ELS siren color for neutral emissive texels, sampled sprites and point lights. Both paths use the same saturation threshold. Colored artwork remains visible, and near-transparent source texels contribute no glow color.

The change is limited to the temporary Three.js playback materials and effects. The converter continues to write and validate the siren color and timing in META, and the download keeps the original YTD bytes.
