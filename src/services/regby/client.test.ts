import { generateLocalSigner, type RegbySigner } from '@regby/sdk/signers';
import { describe, expect, it } from 'vitest';

import { REGBY_RELAYS } from '@/config/regby';

import { envelopeCipher, relaysFor, usableEnvelope } from './client';

/** An extension signer that exposes only one cipher, as some do. */
function onlyCipher(which: 'nip04' | 'nip44'): RegbySigner {
  const signer = generateLocalSigner();
  return which === 'nip04' ? { ...signer, nip44: null } : { ...signer, nip04: null };
}

describe('envelopeCipher', () => {
  it('seals NIP-17 with NIP-44 and sends NIP-04 with NIP-04', () => {
    const signer = generateLocalSigner();
    expect(envelopeCipher(signer, 'nip17')).toBe(signer.nip44);
    expect(envelopeCipher(signer, 'nip04')).toBe(signer.nip04);
  });

  it('is null for a cipher the signer lacks', () => {
    expect(envelopeCipher(onlyCipher('nip04'), 'nip17')).toBeNull();
    expect(envelopeCipher(onlyCipher('nip44'), 'nip04')).toBeNull();
  });
});

describe('usableEnvelope', () => {
  it('keeps the picked envelope when the signer has both ciphers', () => {
    const signer = generateLocalSigner();
    expect(usableEnvelope(signer, 'nip17')).toBe('nip17');
    expect(usableEnvelope(signer, 'nip04')).toBe('nip04');
  });

  it('falls back to the envelope the signer can speak', () => {
    expect(usableEnvelope(onlyCipher('nip04'), 'nip17')).toBe('nip04');
    expect(usableEnvelope(onlyCipher('nip44'), 'nip04')).toBe('nip17');
  });
});

describe('relaysFor', () => {
  it('sends NIP-04 to every relay', () => {
    expect(relaysFor('nip04')).toEqual(REGBY_RELAYS.map((relay) => relay.url));
  });

  it('leaves out a relay that refuses gift wraps from NIP-17', () => {
    expect(relaysFor('nip17')).toEqual(['wss://dm1.zentext.me', 'wss://dm2.nostr.box']);
  });
});
