# White roof lights after importing only the model and textures

The Kia reproduced the reported white flare when Skytool imported only the converted base YFT and its YTD. The original build lit twelve white glow sprites and three white point lights. The previous regression had used the matching META files, so it only covered the configured preview path.

The converted slot meshes mapped to the white LED patches in `lzn_led`. The prior META tinted those white work lamps blue in preview. The actual blue end modules were assigned to the same extras as the Kia grille lights and remained stored at one hundredth of operating size in the donor. The donor also has blue alternates behind the central clear and red auxiliary housings.

Restore the original donor emergency emitters behind the two blue lenses to full size, give each end its own roof-only siren bone, and preserve the original LED texture. Keep the central auxiliary emitters out of those siren channels. Verify that the packed base model and high-detail model retain the Kia's other parts and that the two blue modules work in Skytool with YFT/YTD and with the full package.
