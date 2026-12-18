/**
 * OpenSSH v1 key files for tests: the committed fixtures, and a writer for
 * the wire format so a test can build the damaged, exotic or tampered key it
 * needs instead of committing one per case.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { concatBytes as concat } from '@noble/hashes/utils.js';
import { base64 } from '@scure/base';
import { expect } from 'vitest';

import { utf8 } from '@/lib/bytes';
import type { KeyErrorCode } from '@/lib/errors';
import { parseEncryptedOpenSSHKey } from '@/services/ssh/openssh';
import type { EncryptedParsedKey } from '@/types/ssh';

export const FIXTURE_PASSPHRASE = {
  'encrypted-ed25519.pem': 'test-passphrase',
  'encrypted-unicode-ed25519.pem': 'pässwörd-ünïcode-✓',
  'unencrypted-ed25519.pem': '',
} as const;

export type FixtureName = keyof typeof FIXTURE_PASSPHRASE;

/** The seed `encrypted-ed25519.pem` decrypts to (chat's vector). */
export const FIXTURE_SEED_HEX = 'c9c8308cb9b2d9152198f80253d7de5c256a43eed7c9d4dc7163eed1fb57a32d';

// A path, not `new URL(literal, import.meta.url)`: under jsdom Vite turns that
// into an asset import, which its file guard refuses for `*.pem`.
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../services/ssh/__fixtures__');

export function fixture(name: FixtureName): string {
  return readFileSync(join(FIXTURES, name), 'utf8');
}

/** The reference key most tests unlock, and its passphrase. */
export const FIXTURE_PEM = fixture('encrypted-ed25519.pem');
export const FIXTURE_PEM_PASSPHRASE = FIXTURE_PASSPHRASE['encrypted-ed25519.pem'];
/** The bcrypt rounds `FIXTURE_PEM` was written with. */
export const FIXTURE_ROUNDS = 4;
/** Card `0000` of `meltify -s 0000` for `FIXTURE_PEM` (ssh-identity.test.ts). */
export const FIXTURE_ZERO_CARD_PUBKEY = '93a3b570070892a22693088314490cf8ca0831ffd88f661ce56ee56a3b3f1089';

/** What a refused key throws, for `toThrow` and `rejects.toThrow`: a `KeyError` with `code`. */
export const keyError = (code: KeyErrorCode, message?: string) =>
  expect.objectContaining({ name: 'KeyError', code, ...(message === undefined ? {} : { message }) });

type Field = Uint8Array | string;

const u32 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
};

/** An SSH `string`: a big-endian length, then the bytes. */
export const sshString = (field: Field): Uint8Array => {
  const bytes = typeof field === 'string' ? utf8(field) : field;
  return concat(u32(bytes.length), bytes);
};

export interface KeyParts {
  cipherName: string;
  kdfName: string;
  kdfData: Uint8Array;
  nkeys: number;
  publicKey: Uint8Array;
  encrypted: Uint8Array;
}

/** The decoded key body, `openssh-key-v1\0` and the framing after it. */
export function keyBytes(parts: KeyParts): Uint8Array {
  return concat(
    utf8('openssh-key-v1\0'),
    sshString(parts.cipherName),
    sshString(parts.kdfName),
    sshString(parts.kdfData),
    u32(parts.nkeys),
    sshString(parts.publicKey),
    sshString(parts.encrypted),
  );
}

export const bcryptKdfData = (salt: Uint8Array, rounds: number): Uint8Array => concat(sshString(salt), u32(rounds));

/** An `ssh-ed25519` public key blob. */
export const ed25519PublicBlob = (publicKey: Uint8Array): Uint8Array =>
  concat(sshString('ssh-ed25519'), sshString(publicKey));

/** A decrypted private block: two check ints, then the key. */
export function privateBlock({
  check1 = 0x01020304,
  check2 = check1,
  keyType = 'ssh-ed25519',
  privateField,
}: {
  check1?: number;
  check2?: number;
  keyType?: string;
  privateField: Uint8Array;
}): Uint8Array {
  return concat(u32(check1), u32(check2), sshString(keyType), sshString(new Uint8Array(32)), sshString(privateField));
}

/** `FIXTURE_PEM` with some of its clear-text fields swapped. */
export function tampered(change: Partial<EncryptedParsedKey>): string {
  const parsed = { ...parseEncryptedOpenSSHKey(FIXTURE_PEM), ...change };
  return armour(
    keyBytes({
      cipherName: parsed.cipherName,
      kdfName: 'bcrypt',
      kdfData: bcryptKdfData(parsed.kdfSalt, parsed.kdfRounds),
      nkeys: 1,
      publicKey: parsed.publicKey,
      encrypted: parsed.encrypted,
    }),
  );
}

/** Armoured PEM, wrapped at 70 columns as `ssh-keygen` writes it. */
export function armour(bytes: Uint8Array): string {
  const body = base64.encode(bytes).match(/.{1,70}/g)?.join('\n') ?? '';
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${body}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

/** The base64 body alone, no armour or line breaks. */
export function bareBody(pem: string): string {
  return pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
}
