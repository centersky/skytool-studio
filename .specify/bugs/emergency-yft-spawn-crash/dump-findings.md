# Saved crash dump findings

Input: `CfxCrashDump_2026_10_26_22_03_30.zip`, minidump `bf369178-7cf1-4dab-bcf7-b9847664f1ef.dmp` and associated CitizenFX log. Analysis stays local under ignored `.local/amg-spawn-crash/`.

## Confirmed

- Access violation at GTA b3258 RVA `0x11EFBAF`, reading address `0xF0`. Exception context has RAX=0. Decoded captured runtime instructions load RAX from `[RBX+0x30]` and then read `[RAX+0xF0]`. These offsets match the original FragType main DrawablePointer and FragDrawable BoundPointer.
- `g65amg_hi.yft` occurs on the faulting thread's captured stack at `0x27c7fcf20`, and again near `0x27c7fed01`.
- The relocation map at RBP `0x27c7feda8` has one entry: virtual base `0x50000000`, memory base `0x19c50cf0000`, length `0x7615E6` = **7,738,854**, exactly the delivered compressed hi file size. The loader context also contains that length.
- The valid delivered RSC7 v162 declares **15,466,496 system bytes + 131,072 graphics bytes** and a non-null main DrawablePointer `0x50E9F2C0`. Original and blue exports have identical system bytes and header.
- The server mounts `resources:/g65amg/data/g65amg_vehicles.meta` but cannot resolve handling hash `0x063b0862` (G65AMG), falling back to ADDER. This is a separate missing supplied dependency, not proof of the fragment-loader crash cause.

## Interpretation

The in-game single-entry map sized to the compressed disk file is inconsistent with the delivered RSC7 resource's actual page sizes. This points to wrong/raw streaming registration or cached registration, rather than an RGB endpoint changing a model pointer. The precise source of that registration mismatch (stale server cache, duplicate resource, sidecar/header override, live file contents) cannot be confirmed without the mounted resource. Heap bytes at RBX are not captured, so do not claim a full byte hash of the live asset from this dump.

Official implementation evidence:

- https://github.com/citizenfx/fivem/blob/master/code/components/citizen-server-impl/src/ResourceStreamComponent.cpp — a non-resource defaults to disk length; RSC7 magic switches to header version/page flags. Cached stream entries preserve isResource/version/flags. A `.stream_raw` sidecar may override header inspection.
- https://github.com/citizenfx/fivem/blob/master/code/components/citizen-resources-client/src/ResourceCacheDeviceV2.cpp — client resource version/page flags come from the server entry metadata.

## Bounded remediation

The user requested an immediate server-ready file instead of further resource collection. Stage the already verified blue native files in a fresh uniquely named resource, with only the three actual META declarations and a single base/hi/YTD in `stream/`. No stale manifest, `.stream_raw`, cache, duplicate native copies, or invented handling is carried over. Require the old `g65amg` resource to be stopped, replace its ensure line, and reconnect. This targets the demonstrated registration discrepancy; a successful runtime spawn is still required. Do not re-encode native geometry or change compression speculatively.
