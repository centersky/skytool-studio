# White glow after roof light conversion

The reported Kia RNR1 with the transplanted Hyundai roof bar flashes white in Skytool after roof-only Non-ELS conversion. Its source YTD contains the original Hyundai LED and cover textures, and Convert defaults to blue.

The converter copies the original YTD and checks the exported META slot colors. In playback, a mapped emitter always receives white material emission, and each authored texture sample takes priority over the configured siren color. A neutral source LED can therefore bloom white even when its Non-ELS slot is blue. Authored colored pixels still need to retain their colors.

Use the configured siren color for neutral emissions and neutral sampled glows. Keep colored texels, unconfigured lamps, geometry, and native files on their existing paths. Compare the same roof-only conversion before and after the fix, verify the YTD bytes and META slot colors, and run the existing playback and export regressions.
