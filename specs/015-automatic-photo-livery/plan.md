# Implementation plan

Build the feature on the current V1 photo input. A native ZIP request contains original models, dictionaries and normalized photographs. The server produces neutral views from actual mesh coordinates, obtains 2D correspondences and marked artwork polygons, fits each camera in TypeScript, and depth-tests projections on the matching mesh. Shared blocks and plate regions use the existing verified livery atlas rules. Window projections reserve independent UV zones and use the read-only CodeWalker inventory to check original and output YFTs. Use the existing native encoder for dictionaries. The browser uses the normal vehicle importer to open the result and offers its already verified ZIP.

The scope is model-independent. Insufficient landmarks, absent or aliased native UVs, unavailable AI and material conflicts have explicit outcomes. There is no global unwrap, geometry replacement, or shader allocation. Source assets are immutable.
