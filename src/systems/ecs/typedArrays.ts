export type U8 = Uint8Array<ArrayBufferLike>;
export type U16 = Uint16Array<ArrayBufferLike>;
export type I8 = Int8Array<ArrayBufferLike>;
export type I16 = Int16Array<ArrayBufferLike>;
export type I32 = Int32Array<ArrayBufferLike>;
export type F32 = Float32Array<ArrayBufferLike>;

export function growU8(src: U8, cap: number): U8 {
  const next = new Uint8Array(new ArrayBuffer(cap));
  next.set(src);
  return next;
}

export function growU16(src: U16, cap: number): U16 {
  const next = new Uint16Array(new ArrayBuffer(cap * 2));
  next.set(src);
  return next;
}

export function growI8(src: I8, cap: number, fill = 0): I8 {
  const next = new Int8Array(new ArrayBuffer(cap));
  if (fill !== 0) next.fill(fill);
  next.set(src);
  return next;
}

export function growI16(src: I16, cap: number): I16 {
  const next = new Int16Array(new ArrayBuffer(cap * 2));
  next.set(src);
  return next;
}

export function growI32(src: I32, cap: number, fill = 0): I32 {
  const next = new Int32Array(new ArrayBuffer(cap * 4));
  if (fill !== 0) next.fill(fill);
  next.set(src);
  return next;
}

export function growF32(src: F32, cap: number): F32 {
  const next = new Float32Array(new ArrayBuffer(cap * 4));
  next.set(src);
  return next;
}
