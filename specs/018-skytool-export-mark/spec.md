# SKYTOOL export mark

Automatically mark model exports with SKYTOOL. The mark lives in the model data and is not drawn on the vehicle. Reimport of a marked native YFT must recognize it. Exports must preserve geometry, original game matching names, authored UVs, textures, skeletons and resource layout. Repeated exports must never duplicate the mark.

The mark is enabled for native model exports and the supported interchange model formats. Skytool does not offer a switch to strip it from an export. An external editor with access to the data can still rewrite it. The label records Skytool provenance and does not change rights to the source assets.
