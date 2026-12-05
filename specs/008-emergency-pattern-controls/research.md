# Research

- Decision: Retain original light identities, texture classification and actual emissive meshes. Current automatic scan and 3D picking already satisfy fidelity requirements.
- Decision: Patch only existing flashiness sequencer/multiples, flash, intensity and setting BPM attributes. Phase rotates an unsigned 32-bit mask. Disabled uses zero sequence/intensity; enabled restores authored/drafted values. Preserve bones/extras/scale/rotation/ordinary lamps.
- Decision: Gate timing editing to original nonrotating, BPM-synchronized entries. Retain timeMultiplier and original group; disclose studio approximation rather than promise ELS/directional/rotator emulation.
- Decision: BPM affects the whole setting including head/tail sequences and shared consumers. Explain scope and require acknowledgement for detected shared settings.
- Decision: Asset-bound, validated JSON saves load atomically without restoring acknowledgement. No new dependencies.
- Sources: [Pinned CodeWalker CarCols reader](https://github.com/dexyfex/CodeWalker/blob/485d56bec00262ed7fa472261cce7bbc6202b96e/CodeWalker.Core/GameFiles/FileTypes/CarColsFile.cs) confirms fields and hierarchy; [Cfx data-file reference](https://docs.fivem.net/docs/game-references/data-files/) documents CARCOLS_FILE/VEHICLE_VARIATION_FILE. Local original RAV4 files confirm available attributes. Neither proves exact game preview equivalence.
- Alternative rejected: synthetic controllers/manifests would bypass original resource configuration. ELS/script emulation needs a separately supported adapter.
