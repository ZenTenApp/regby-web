import { describe, expect, it } from 'vitest';

import { copyBytes, equalBytes, fromUtf8, readU32BE, utf8, wipe } from './bytes';

describe('utf8', () => {
  it('round-trips text whose byte length exceeds its string length', () => {
    const bytes = utf8('pä✓');
    expect(bytes.length).toBe(6);
    expect(fromUtf8(bytes)).toBe('pä✓');
  });
});

describe('readU32BE', () => {
  it('reads big-endian at an offset', () => {
    expect(readU32BE(new Uint8Array([9, 0x01, 0x02, 0x03, 0x04]), 1)).toBe(0x01020304);
  });

  it('reads past the top bit as unsigned', () => {
    expect(readU32BE(new Uint8Array([0xff, 0xff, 0xff, 0xff]), 0)).toBe(0xffffffff);
  });

  it('honours a view that starts inside its buffer', () => {
    const view = new Uint8Array([0xaa, 0, 0, 0, 7]).subarray(1);
    expect(readU32BE(view, 0)).toBe(7);
  });

  it('refuses to read past the end of a view', () => {
    const view = new Uint8Array([0, 0, 0, 0, 1, 2]).subarray(0, 3);
    expect(() => readU32BE(view, 0)).toThrow(RangeError);
  });
});

describe('copyBytes', () => {
  it('copies, so wiping the source leaves the copy intact', () => {
    const source = new Uint8Array([1, 2, 3, 4]);
    const copy = copyBytes(source, 1, 3);
    wipe(source);
    expect([...copy]).toEqual([2, 3]);
  });

  it('copies the whole buffer by default', () => {
    expect([...copyBytes(new Uint8Array([5, 6]))]).toEqual([5, 6]);
  });
});

describe('equalBytes', () => {
  it('compares length and every byte', () => {
    expect(equalBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(equalBytes(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(equalBytes(new Uint8Array([1, 2]), new Uint8Array([2, 2]))).toBe(false);
    expect(equalBytes(new Uint8Array([1]), new Uint8Array([1, 0]))).toBe(false);
    expect(equalBytes(new Uint8Array([]), new Uint8Array([]))).toBe(true);
  });
});

describe('wipe', () => {
  it('zeroes every buffer given and skips missing ones', () => {
    const a = new Uint8Array([1, 2]);
    const b = new Uint8Array([3]);
    wipe(a, null, undefined, b);
    expect([...a, ...b]).toEqual([0, 0, 0]);
  });

  it('reaches the parent through a view', () => {
    const parent = new Uint8Array([1, 2, 3]);
    wipe(parent.subarray(1));
    expect([...parent]).toEqual([1, 0, 0]);
  });
});
