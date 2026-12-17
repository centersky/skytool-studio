# Slovak plate installation

Open **EČV / ŠPZ** in the Model or Livery workspace after importing the original PC RSC7 YFT and its matching YTD. Supply the original companion `_hi.yft` when the resource uses it. The detector first checks real plate materials and compact atlas geometry. It suggests positions based on actual triangles when the model has no identifiable plates. Select an end to check it in 3D, pick a surface manually if needed, and adjust position, depth, width, height or tilt. Cancel clears the draft.

**Apply & export YFT + YTD** writes a native update archive. The plate includes the supplied Kodiaq Slovak artwork, registration shader, and BY SKY frame signature. The original source files stay on disk. Existing asset geometry sits behind the added plate, so large manual moves can expose a prior plate that is baked into the original model. Skytool previews blank registration fields. GTA/FiveM supplies their text.

The browser workflow was exercised with a civilian Peugeot 407 SW through automatic fitting, front and rear views, surface picking, draft changes, cancel, download and reimport. Native exports also reopened in CodeWalker.Core on Kia Sportage, Škoda Kodiaq and Hyundai. The native reader verified the appended drawables, bones, LODs, retained vertex and index data, and existing dictionary texture payloads. Runtime behavior was not verified inside FiveM.
