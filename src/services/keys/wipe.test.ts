/**
 * Secret hygiene: every buffer that held key material is zeroed once used
 * (see `lib/bytes.ts`). Mutation testing found no test noticed a dropped
 * `wipe`, so this one watches each call and checks what it zeroed.
 */
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { getPublicKey } from 'nostr-tools/pure';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { wipe } from '@/lib/bytes';
import { decryptOpenSSHPrivateBlock, estimateDecryptSeconds } from '@/services/ssh/bcrypt';
import { convertOpenSSHEd25519 } from '@/services/ssh';
import { parseEncryptedOpenSSHKey } from '@/services/ssh/openssh';
import { keyWorker } from '@/services/worker/client';
import { installInProcessKeyWorker } from '@/test/key-worker';
import {
  FIXTURE_PEM as PEM,
  FIXTURE_PEM_PASSPHRASE as PASSPHRASE,
  FIXTURE_ROUNDS,
  FIXTURE_SEED_HEX,
  FIXTURE_ZERO_CARD_PUBKEY,
  ed25519PublicBlob,
  tampered,
} from '@/test/ssh-keys';

import { nostrKeyFromSshSeed } from './nip06';
import { sshSecretKey } from './ssh-identity';
import { loginWithSsh } from './ssh-login';
import { deriveSubaccountSeed } from './subaccount';

vi.mock('@/lib/bytes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/bytes')>();
  return { ...actual, wipe: vi.fn(actual.wipe) };
});

beforeEach(() => vi.mocked(wipe).mockClear());

/** Every buffer handed to `wipe` since the last clear, as zeroed now. */
function wiped(): Uint8Array[] {
  return vi
    .mocked(wipe)
    .mock.calls.flat()
    .filter((buffer): buffer is Uint8Array => buffer instanceof Uint8Array);
}

const isZero = (buffer: Uint8Array) => buffer.every((byte) => byte === 0);
const lengths = (buffers: Uint8Array[]) => buffers.map((buffer) => buffer.length).sort((a, b) => a - b);

describe('wiping key material', () => {
  it('deriveSubaccountSeed zeroes the name hash and the hashed material', () => {
    const seed = hexToBytes(FIXTURE_SEED_HEX);
    const derived = deriveSubaccountSeed(seed, 'alice');
    expect(lengths(wiped())).toEqual([32, 64]);
    expect(wiped().every(isZero)).toBe(true);
    expect(isZero(derived)).toBe(false);
  });

  it("nostrKeyFromSshSeed zeroes the BIP39 seed and both BIP32 private keys, not the caller's seed", () => {
    const seed = hexToBytes(FIXTURE_SEED_HEX);
    const key = nostrKeyFromSshSeed(seed, '');
    expect(lengths(wiped())).toEqual([32, 32, 64]);
    expect(wiped().every(isZero)).toBe(true);
    expect(bytesToHex(seed)).toBe(FIXTURE_SEED_HEX);
    expect(isZero(key)).toBe(false);
  });

  it('decryptOpenSSHPrivateBlock zeroes the passphrase bytes and the derived AES key and IV', () => {
    const block = decryptOpenSSHPrivateBlock(parseEncryptedOpenSSHKey(PEM), PASSPHRASE);
    expect(lengths(wiped())).toEqual([PASSPHRASE.length, 48]);
    expect(wiped().every(isZero)).toBe(true);
    expect(isZero(block)).toBe(false);
  });

  it('estimateDecryptSeconds zeroes its sample output', () => {
    estimateDecryptSeconds(FIXTURE_ROUNDS);
    expect(lengths(wiped())).toEqual([48]);
  });

  it('convertOpenSSHEd25519 zeroes the decrypted private block, keeping the seed it returns', () => {
    const seed = convertOpenSSHEd25519(PEM, PASSPHRASE);
    const encryptedLength = parseEncryptedOpenSSHKey(PEM).encrypted.length;
    expect(lengths(wiped())).toContain(encryptedLength);
    expect(wiped().every(isZero)).toBe(true);
    expect(bytesToHex(seed)).toBe(FIXTURE_SEED_HEX);
  });

  it('convertOpenSSHEd25519 zeroes the seed it refuses', () => {
    const otherKey = tampered({ publicKey: ed25519PublicBlob(new Uint8Array(32).fill(9)) });
    vi.mocked(wipe).mockClear();
    expect(() => convertOpenSSHEd25519(otherKey, PASSPHRASE)).toThrow();
    // The seed (32) and the block it came from, beside bcrypt's own two.
    const blockLength = parseEncryptedOpenSSHKey(PEM).encrypted.length;
    expect(lengths(wiped())).toEqual([PASSPHRASE.length, 32, 48, blockLength].sort((a, b) => a - b));
    expect(wiped().every(isZero)).toBe(true);
  });

  it('sshSecretKey zeroes the SSH seed and the subaccount seed', () => {
    const key = sshSecretKey({ pem: PEM, passphrase: PASSPHRASE, subaccount: '0000', cardLabel: '0000' });
    const calls = vi.mocked(wipe).mock.calls;
    const last = calls.at(-1) ?? [];
    expect(last).toHaveLength(2);
    expect(last.every((buffer) => buffer instanceof Uint8Array && buffer.length === 32 && isZero(buffer))).toBe(true);
    expect(last[0]).not.toBe(last[1]);
    expect(getPublicKey(key)).toBe(FIXTURE_ZERO_CARD_PUBKEY);
  });
});

describe('wiping the key the worker hands back', () => {
  beforeEach(installInProcessKeyWorker);
  afterEach(() => keyWorker.terminate());

  it('zeroes its copy once the signer holds its own', async () => {
    const request = keyWorker.request.bind(keyWorker);
    const received: Uint8Array[] = [];
    vi.spyOn(keyWorker, 'request').mockImplementation((async (kind: 'ssh-login', payload: never) => {
      const result = await request(kind, payload);
      received.push(result.secretKey);
      return result;
    }) as typeof keyWorker.request);
    const signer = await loginWithSsh({ pem: PEM, passphrase: PASSPHRASE });
    expect(received.map(isZero)).toEqual([true]);
    expect(signer.pubkey).toBe(FIXTURE_ZERO_CARD_PUBKEY);
    // The signer still signs with its own copy.
    const event = await signer.signEvent({ kind: 1, created_at: 0, tags: [], content: '' });
    expect(event.pubkey).toBe(signer.pubkey);
  });
});
