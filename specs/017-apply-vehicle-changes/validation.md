# Apply vehicle changes

In the Model or Livery workspace, use **EČV / ŠPZ → Apply plates to vehicle**. For headlights or siren appearance, edit the preview in **Lights** and use **Apply light changes**. Flash controls use the same Apply action. In Convert, **Apply Non-ELS conversion** installs the approved mapping on the vehicle.

The arrow beside **Export vehicle** reverses the most recent application in the current editor session. Each application updates the active vehicle with validated native assets. The full FiveM export combines the active YFT, supplied high-detail companion, YTD, META, and resource manifest. A pending preview must be applied or discarded before export.

The Edge browser test applied plates, an appearance change to the original Hyundai light atlas, and Non-ELS conversion in order. Each Apply updated the vehicle without downloading, the final package contained all edits, and undo restored the previous YFT and YTD hashes in reverse order. A second run changed the converted siren's native tempo, verified the updated META with byte-identical YFT and YTD, and restored the prior tempo in the panel using undo. Lint, production build, 259 unit tests, and 23 API tests passed. FiveM runtime was not tested.
