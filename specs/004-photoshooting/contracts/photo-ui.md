# Photo UI / rendering contract
- One button named Photoshooting (aria-pressed); old workspace nav absent.
- PhotoStudioPanel owns no vehicle data; controlled settings and callbacks only.
- Photo mode conceals mounted existing WorkspacePanels and toolbar/AI footer; Escape/close restores editor. Asset mutation shortcuts are gated.
- Viewport3D receives optional photo settings/camera/capture requests; same renderer/native scene and current UV/texture preview remain mounted.
- Actual emitters use photo-local steady override; original editor playback/strength/mode stays stored.
- ViewportFrame fits aspect centrally; full editor canvas behavior remains unchanged when ratio absent.
- Capture hides diagnostics, freezes frame phase, uses actual material/bloom, exact output dimensions and finally restores renderer/camera/bloom size. Oversized unsupported requests return error, never a silent smaller file.
- PNG snapshot is copied before restoring visible canvas; encode/save asynchronously with busy/error result. No original files/buffers or material specs change.
