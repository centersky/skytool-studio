# Rigid drawable bone index read from the wrong byte

FiveM screenshots show the prior Kia roof separating. The editor previously validated its skinned preview only. The new Kia moves the complete housing into a rigid chassis drawable and uses native blue coronas with scaling and rotation switched off.

The new archive exposed a separate reproducible Skytool defect. CodeWalker.Core reopens two rigid anchors bound to bones 6 and 7. The TypeScript preview joined both into a chassis material at the origin. The preview, emergency inspector and conversion scanner read a little-endian 16-bit field at 0x2A. The native drawable model stores the one-byte bone index at 0x2B.

Read the correct field in each scanner. Update the existing API fixture to use the native byte layout and retain its position, conversion and reopening checks. Independently validate the new archive and exercise both playback phases in Skytool. FiveM runtime validation requires a game or server instance.
