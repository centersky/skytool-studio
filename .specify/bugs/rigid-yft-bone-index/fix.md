# Native rigid binding fix

The preview decoder, emergency inspector and converter now read the declared bone index byte at 0x2B. The existing conversion fixture writes the same native field and still tests the bone identity, native conversion and preview position. No application UI or packaged vehicle textures change.
