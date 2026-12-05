# Data model

- Native component: model filename, drawable/model/geometry addresses, geometry slot,
  material index, bone binding, referenced vertex/index buffers and UV declaration.
- Paint assignment: existing shader within the same drawable's shader group, actual
  texture sampler/target and required UV channel.
- UV edit: stable native component ID, assignment, projection or authored-UV transform,
  normalized destination region. Originals are immutable; operations replay from originals.
- Visual island edit: exact native triangle IDs and a six-value affine matrix in authored
  UV coordinates; destination bounds validate atlas containment, never define geometry.
- Source provenance: component ID, original native vertex/triangle index arrays and local
  vertex offset, retained through winding correction/filtering/bone splits/consolidation.
- Draft: island ID to affine matrix; cloned UV arrays update GPU buffers until save/cancel.
- Edited session: original asset set, ordered operations, independently reopened modified
  buffers, preview fingerprint and last validation report. New model import clears it.
- Validation: input/output hashes, allowed byte ranges, unchanged-byte proof, independent
  UV/material verification, skeleton/count comparison, exclusions and external-check status.

Transitions: original -> inspected -> validated edits -> preview/export; a failed operation
leaves the previous state intact. Revert restores originals and clears operations.
