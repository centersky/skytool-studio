# Research

Decision: investigate surgical native resource patching, retaining original RSC7 segment
sizes and logical addresses. Avoid serializing the entire fragment through YftFile.Save.
The current application writes only YTD and correctly blocks arbitrary Mode B requests.

Evidence: pinned CodeWalker commit 485d56bec00262ed7fa472261cce7bbc6202b96e exposes each
DrawableModel's ShaderMappingPointer, per-geometry VertexBuffer and declaration, and supports
independent reopening. Original resource bytes outside approved UV/material mapping ranges
can be compared exactly, preserving unknown data rather than reconstituting it.

Initial supported scope: existing native components, existing UV attributes, existing
compatible shader assignments and explicit projection/region edits. Shared buffer aliases,
missing attributes or required shader allocations must fail until a validated path exists.
The native proof must run on actual assets before its UI actions/export are enabled.

Sources: local pinned CodeWalker Drawable.cs/ResourceBuilder.cs and
https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/Resources/Drawable.cs
and https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/FileTypes/YftFile.cs.
Independent offline validation does not establish GUI/runtime compatibility.
