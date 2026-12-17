# Native asset export adapter

This local process reads YFTs, writes YTDs and reopens both with CodeWalker.Core. The Slovak plate operation appends bounded drawable and shader data to native YFTs and checks the existing vertex and index payloads after reopening. The standard Ready-to-Paint export validates UV hashes and material references.

Run `scripts/setup-asset-export.ps1` from the project root. Generated binaries, restored packages and downloaded sources are local build artifacts. The frontend talks only to the local Express API; .NET does not run in the browser.

Protocol 2 reports original/output texture counts and full payload hashes. Only selected entries are replaced; every other entry's payload, dimensions, format, usage and mip metadata must survive reopening. Original block-aligned non-power-of-two dimensions are supported. Mips stop before a size cannot be represented by the legacy reader's stride calculation (1892 x 1420 retains one level). Setup writes the protocol marker; older adapters are rebuilt by START-WINDOWS.cmd.

Upstream sources and notices:

- [CodeWalker by dexyfex](https://github.com/dexyfex/CodeWalker/tree/485d56bec00262ed7fa472261cce7bbc6202b96e), [source readme](https://github.com/dexyfex/CodeWalker/blob/485d56bec00262ed7fa472261cce7bbc6202b96e/Readme_Src.txt) and [Notice.txt](https://github.com/dexyfex/CodeWalker/blob/485d56bec00262ed7fa472261cce7bbc6202b96e/Notice.txt). Its source readme states: “This source code is released for educational purposes only.” Setup retrieves the original source and notices; this project does not redistribute CodeWalker binaries or represent its terms as a general production license. Review upstream terms for your intended use.
- [BCnEncoder.NET](https://github.com/Nominom/BCnEncoder.NET), NuGet `BCnEncoder.Net` version `2.3.0`: BC3/DXT5 encoder, MIT / Unlicense. Its dependencies retain their respective notices.
- SharpDX `4.2.0` is restored through CodeWalker.Core; retain the upstream package notices when distributing a separately built tool.

CodeWalker.Core reopens files offline. This does not launch CodeWalker GUI, OpenIV or FiveM. The validation report distinguishes these checks explicitly.
