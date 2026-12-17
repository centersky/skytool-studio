export const SKYTOOL_EXPORT_MARK = 'SKYTOOL';
export const SKYTOOL_DRAWABLE_SUFFIX = `[${SKYTOOL_EXPORT_MARK}]`;

/** PC RSC7 FragType and its root FragDrawable store 64-bit virtual pointers. */
export function readNativeExportMark(system: Uint8Array): typeof SKYTOOL_EXPORT_MARK | undefined {
  const view = new DataView(system.buffer, system.byteOffset, system.byteLength);
  const systemPointer = (address: number) => {
    if (address < 0 || address + 8 > view.byteLength || view.getUint32(address + 4, true) !== 0) return -1;
    const pointer = view.getUint32(address, true);
    const offset = pointer & 0x0fffffff;
    return (pointer >>> 28) === 5 && offset > 0 && offset < system.length ? offset : -1;
  };
  const drawable = systemPointer(0x30);
  if (drawable < 0) return undefined;
  const name = systemPointer(drawable + 0x130);
  if (name < 0) return undefined;
  const maxEnd = Math.min(name + 2048, system.length);
  let end = name;
  while (end < maxEnd && system[end] !== 0) ++end;
  if (end === maxEnd) return undefined;
  const text = new TextDecoder().decode(system.subarray(name, end));
  return text === SKYTOOL_DRAWABLE_SUFFIX || text.endsWith(` ${SKYTOOL_DRAWABLE_SUFFIX}`) ? SKYTOOL_EXPORT_MARK : undefined;
}
