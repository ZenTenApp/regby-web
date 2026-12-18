/**
 * Decrypting a key to its seed: bcrypt_pbkdf, aes256-ctr, and the check that
 * the header names the key that was unlocked.
 */
import { bytesToHex } from '@noble/hashes/utils.js';
import { describe, expect, it, vi } from 'vitest';

import {
  FIXTURE_PASSPHRASE,
  FIXTURE_PEM as PEM,
  FIXTURE_PEM_PASSPHRASE as PASSPHRASE,
  FIXTURE_SEED_HEX,
  ed25519PublicBlob,
  fixture,
  keyError,
  tampered,
} from '@/test/ssh-keys';

import { decryptOpenSSHPrivateBlock, estimateDecryptSeconds } from './bcrypt';
import { convertOpenSSHEd25519 } from './index';
import { parseEncryptedOpenSSHKey } from './openssh';

describe('convertOpenSSHEd25519', () => {
  it("decrypts the reference key to chat's seed", () => {
    expect(bytesToHex(convertOpenSSHEd25519(PEM, PASSPHRASE))).toBe(FIXTURE_SEED_HEX);
  });

  it('reads the passphrase as UTF-8 bytes, not UTF-16 units', () => {
    const pem = fixture('encrypted-unicode-ed25519.pem');
    expect(convertOpenSSHEd25519(pem, FIXTURE_PASSPHRASE['encrypted-unicode-ed25519.pem'])).toHaveLength(32);
  });

  it('refuses a header that names another key than the one unlocked', () => {
    const other = ed25519PublicBlob(new Uint8Array(32).fill(9));
    expect(() => convertOpenSSHEd25519(tampered({ publicKey: other }), PASSPHRASE)).toThrow(keyError('damaged-key'));
  });

  it('reads a wrong passphrase as such', () => {
    expect(() => convertOpenSSHEd25519(PEM, 'test-passphrasE')).toThrow(keyError('wrong-passphrase'));
  });

  it('refuses an unencrypted key before any KDF runs', () => {
    expect(() => convertOpenSSHEd25519(fixture('unencrypted-ed25519.pem'), '')).toThrow(keyError('unencrypted-key'));
  });
});

describe('decryptOpenSSHPrivateBlock', () => {
  const parsed = parseEncryptedOpenSSHKey(PEM);

  it('refuses a cipher other than aes256-ctr', () => {
    const gcm = { ...parsed, cipherName: 'aes256-gcm@openssh.com' };
    expect(() => decryptOpenSSHPrivateBlock(gcm, PASSPHRASE)).toThrow(keyError('unsupported-cipher'));
  });

  it('refuses KDF parameters bcrypt_pbkdf rejects', () => {
    expect(() => decryptOpenSSHPrivateBlock({ ...parsed, kdfRounds: 0 }, PASSPHRASE)).toThrow(keyError('bad-format'));
    expect(() => decryptOpenSSHPrivateBlock({ ...parsed, kdfSalt: new Uint8Array() }, PASSPHRASE)).toThrow(keyError('bad-format'));
  });

  it('decrypts to a block that opens with matching check ints', () => {
    const block = decryptOpenSSHPrivateBlock(parsed, PASSPHRASE);
    expect(block).toHaveLength(parsed.encrypted.length);
    expect(bytesToHex(block.subarray(0, 4))).toBe(bytesToHex(block.subarray(4, 8)));
  });
});

describe('estimateDecryptSeconds', () => {
  it("scales a two-round sample to the key's rounds", () => {
    vi.spyOn(performance, 'now').mockReturnValueOnce(1_000).mockReturnValueOnce(1_040);
    // 40 ms for 2 rounds is 20 ms a round; 100 rounds is 2 s.
    expect(estimateDecryptSeconds(100)).toBeCloseTo(2, 10);
  });

  it('times a real bcrypt run, not a refused one', () => {
    // Two real rounds take milliseconds; a refused call (no passphrase) takes microseconds.
    expect(estimateDecryptSeconds(16)).toBeGreaterThan(0.001);
  });
});
