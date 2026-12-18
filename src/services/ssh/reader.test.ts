import { describe, expect, it } from 'vitest';

import { keyError, sshString } from '@/test/ssh-keys';

import { SSHReader } from './reader';

describe('SSHReader', () => {
  it('reads uint32s, blobs and strings in order', () => {
    const reader = new SSHReader(new Uint8Array([0, 0, 1, 0, ...sshString('ssh-ed25519'), ...sshString(new Uint8Array([7, 8]))]));
    expect(reader.readUInt32()).toBe(256);
    expect(reader.readString()).toBe('ssh-ed25519');
    expect([...reader.readBlob()]).toEqual([7, 8]);
  });

  it('returns blobs as views into the source', () => {
    const bytes = sshString(new Uint8Array([1, 2]));
    const blob = new SSHReader(bytes).readBlob();
    bytes.fill(0);
    expect([...blob]).toEqual([0, 0]);
  });

  it('flags a blob longer than what is left as damage, not a short read', () => {
    expect(() => new SSHReader(new Uint8Array([0, 0, 0, 9, 1, 2, 3])).readBlob()).toThrow(keyError('damaged-key'));
  });

  it('flags a uint32 cut short as damage', () => {
    expect(() => new SSHReader(new Uint8Array([0, 0, 1])).readUInt32()).toThrow(keyError('damaged-key'));
  });

  it('reads a blob that ends exactly at the end', () => {
    expect([...new SSHReader(sshString(new Uint8Array([5]))).readBlob()]).toEqual([5]);
  });
});
