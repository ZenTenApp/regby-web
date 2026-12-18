/**
 * Parsing what users paste. A key must be found whatever wraps it, and every
 * failure must land on the code whose advice fits: `bad-format` (find the
 * right key), `damaged-key` (copy it again), or an unsupported kind.
 */
import { describe, expect, it } from 'vitest';

import { wipe } from '@/lib/bytes';
import {
  FIXTURE_PEM as PEM,
  FIXTURE_ROUNDS,
  armour,
  bareBody,
  bcryptKdfData,
  ed25519PublicBlob,
  fixture,
  keyBytes,
  keyError,
  privateBlock,
  sshString,
  type KeyParts,
} from '@/test/ssh-keys';

import { extractEd25519Seed, headerEd25519PublicKey, parseEncryptedOpenSSHKey, parseOpenSSHPrivateKey } from './openssh';

const BODY = bareBody(PEM);

const BASE_PARTS: KeyParts = {
  cipherName: 'aes256-ctr',
  kdfName: 'bcrypt',
  kdfData: bcryptKdfData(new Uint8Array(16).fill(1), 24),
  nkeys: 1,
  publicKey: ed25519PublicBlob(new Uint8Array(32).fill(2)),
  encrypted: new Uint8Array(64),
};

const withParts = (parts: Partial<KeyParts>): string => armour(keyBytes({ ...BASE_PARTS, ...parts }));

describe('parseOpenSSHPrivateKey: finding the key', () => {
  it.each([
    ['armoured PEM', PEM],
    ['armoured PEM on one line', PEM.replace(/\n/g, ' ')],
    ['a bare body', BODY],
    ['a body in a JSON wrapper', JSON.stringify({ key: BODY })],
    ['a body glued to an env var name', `SSH_KEY=${BODY}`],
    ['a body with zero-width characters pasted in', `${BODY.slice(0, 40)}\u200b${BODY.slice(40, 80)}\u2060${BODY.slice(80)}`],
    ['Windows line endings', PEM.replace(/\n/g, '\r\n')],
  ])('reads %s', (_shape, pasted) => {
    const parsed = parseOpenSSHPrivateKey(pasted);
    expect(parsed.kdfName).toBe('bcrypt');
    expect(parsed.cipherName).toBe('aes256-ctr');
    if (parsed.kdfName === 'bcrypt') expect(parsed.kdfRounds).toBe(FIXTURE_ROUNDS);
  });

  it.each([
    ['empty text', ''],
    ['a public key', 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl user@host'],
    ['a PEM of another kind', '-----BEGIN RSA PRIVATE KEY-----\nMIIEow==\n-----END RSA PRIVATE KEY-----'],
  ])('finds no key in %s', (_shape, pasted) => {
    expect(() => parseOpenSSHPrivateKey(pasted)).toThrow(keyError('bad-format'));
  });
});

describe('parseOpenSSHPrivateKey: damage', () => {
  it('flags a body cut short of its base64 padding', () => {
    expect(() => parseOpenSSHPrivateKey(BODY.slice(0, -1))).toThrow(keyError('damaged-key'));
  });

  it('flags a body cut mid-framing', () => {
    // 4-character steps keep the base64 itself valid, so the framing is what fails.
    expect(() => parseOpenSSHPrivateKey(BODY.slice(0, 120))).toThrow(keyError('damaged-key'));
  });

  it('flags a body whose magic is right only as far as the prefix', () => {
    const bytes = keyBytes(BASE_PARTS);
    bytes[13] = 0x58; // `openssh-key-v1\0` -> `openssh-key-vX\0`
    expect(() => parseOpenSSHPrivateKey(armour(bytes))).toThrow(keyError('damaged-key'));
  });

  it('flags a body that is nothing but the magic', () => {
    expect(() => parseOpenSSHPrivateKey(armour(keyBytes(BASE_PARTS).subarray(0, 15)))).toThrow(keyError('damaged-key'));
  });

  it('flags a body whose magic is followed by nothing usable', () => {
    expect(() => parseOpenSSHPrivateKey(armour(keyBytes(BASE_PARTS).subarray(0, 16)))).toThrow(keyError('damaged-key'));
  });

  it.each([0, 2])('flags a key count of %i as damage', (nkeys) => {
    expect(() => parseOpenSSHPrivateKey(withParts({ nkeys }))).toThrow(keyError('damaged-key'));
  });
});

describe('parseOpenSSHPrivateKey: what it reads', () => {
  it('reads every field of a bcrypt key', () => {
    const parsed = parseOpenSSHPrivateKey(withParts({}));
    expect(parsed).toEqual({
      kdfName: 'bcrypt',
      cipherName: 'aes256-ctr',
      publicKey: BASE_PARTS.publicKey,
      kdfSalt: new Uint8Array(16).fill(1),
      kdfRounds: 24,
      encrypted: BASE_PARTS.encrypted,
    });
  });

  it('reads an unencrypted key without KDF parameters', () => {
    const parsed = parseOpenSSHPrivateKey(fixture('unencrypted-ed25519.pem'));
    expect(parsed.kdfName).toBe('none');
    expect(parsed.cipherName).toBe('none');
    expect(parsed).not.toHaveProperty('kdfSalt');
  });

  it('refuses a KDF it cannot run', () => {
    expect(() => parseOpenSSHPrivateKey(withParts({ kdfName: 'scrypt' }))).toThrow(keyError('unsupported-kdf'));
  });
});

describe('parseEncryptedOpenSSHKey', () => {
  it('passes an encrypted key through', () => {
    expect(parseEncryptedOpenSSHKey(PEM).kdfName).toBe('bcrypt');
  });

  it('refuses a key with no passphrase', () => {
    expect(() => parseEncryptedOpenSSHKey(fixture('unencrypted-ed25519.pem'))).toThrow(keyError('unencrypted-key'));
  });
});

describe('headerEd25519PublicKey', () => {
  it('reads the raw public key out of the header blob', () => {
    expect(headerEd25519PublicKey(parseOpenSSHPrivateKey(withParts({})))).toEqual(new Uint8Array(32).fill(2));
  });

  it('refuses a key type other than Ed25519', () => {
    const rsa = new Uint8Array([...sshString('ssh-rsa'), ...sshString(new Uint8Array(8))]);
    expect(() => headerEd25519PublicKey(parseOpenSSHPrivateKey(withParts({ publicKey: rsa })))).toThrow(keyError('unsupported-keytype'));
  });
});

describe('extractEd25519Seed', () => {
  const field = new Uint8Array(64).map((_, i) => i + 1);

  it('returns the first 32 bytes of the private field, as a view', () => {
    const block = privateBlock({ privateField: field });
    const seed = extractEd25519Seed(block);
    expect([...seed]).toEqual([...field.subarray(0, 32)]);
    wipe(block);
    expect(seed.every((byte) => byte === 0)).toBe(true);
  });

  it('reads mismatched check ints as a wrong passphrase', () => {
    expect(() => extractEd25519Seed(privateBlock({ check1: 1, check2: 2, privateField: field }))).toThrow(keyError('wrong-passphrase'));
  });

  it('refuses a private block of another key type', () => {
    expect(() => extractEd25519Seed(privateBlock({ keyType: 'ssh-rsa', privateField: field }))).toThrow(keyError('unsupported-keytype'));
  });

  it('takes a private field of exactly 32 bytes', () => {
    expect(extractEd25519Seed(privateBlock({ privateField: field.subarray(0, 32) }))).toHaveLength(32);
  });

  it('flags a private field shorter than a seed as damage', () => {
    expect(() => extractEd25519Seed(privateBlock({ privateField: field.subarray(0, 31) }))).toThrow(keyError('damaged-key'));
  });
});
