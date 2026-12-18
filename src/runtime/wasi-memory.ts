// The pinned interpreters each define one wasm32 memory without a maximum.
// Set its hard maximum before compilation, never after a guest has run. Fail
// closed on changes to this layout (imports, shared memories, new formats).
export function limitWasiMemory(bytes: Uint8Array, pages: number): Uint8Array<ArrayBuffer> {
  let offset = 8;
  const readU32 = () => {
    let value = 0;
    for (let shift = 0; shift <= 28 && offset < bytes.length; shift += 7) {
      const byte = bytes[offset++];
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw Error('Invalid WASM size');
  };
  if (pages < 128 || pages >= 16384 || !Number.isInteger(pages)) throw Error('Invalid memory limit');
  while (offset < bytes.length) {
    const id = bytes[offset++];
    const sizeOffset = offset;
    const size = readU32();
    const end = offset + size;
    if (id === 5) {
      if (size > 6 || sizeOffset + 1 !== offset || readU32() !== 1 || readU32() !== 0 ||
          readU32() > pages || offset !== end) throw Error('Unexpected WASM memory');
      const limited = new Uint8Array(bytes.length + 2);
      limited.set(bytes.subarray(0, end));
      limited[sizeOffset] = size + 2;
      limited[sizeOffset + 2] = 1; // limits with a declared maximum
      limited.set([128 | (pages & 127), pages >> 7], end);
      limited.set(bytes.subarray(end), end + 2);
      return limited;
    }
    offset = end;
  }
  throw Error('Missing WASM memory');
}
