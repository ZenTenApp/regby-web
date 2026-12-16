import { describe, expect, it } from 'vitest';

import { generatedSigner, type Signer } from '@/services/keys/signer';

import { specCipher, usableSpec } from './client';

/** An extension signer that exposes only one cipher, as some do. */
function onlyCipher(which: 'nip04' | 'nip44'): Signer {
  const signer = generatedSigner();
  return which === 'nip04' ? { ...signer, nip44: null } : { ...signer, nip04: null };
}

describe('specCipher', () => {
  it('seals NIP-17 with NIP-44 and sends NIP-04 with NIP-04', () => {
    const signer = generatedSigner();
    expect(specCipher(signer, 'nip17')).toBe(signer.nip44);
    expect(specCipher(signer, 'nip04')).toBe(signer.nip04);
  });

  it('is null for a cipher the signer lacks', () => {
    expect(specCipher(onlyCipher('nip04'), 'nip17')).toBeNull();
    expect(specCipher(onlyCipher('nip44'), 'nip04')).toBeNull();
  });
});

describe('usableSpec', () => {
  it('keeps the picked spec when the signer has both ciphers', () => {
    const signer = generatedSigner();
    expect(usableSpec(signer, 'nip17')).toBe('nip17');
    expect(usableSpec(signer, 'nip04')).toBe('nip04');
  });

  it('falls back to the spec the signer can speak', () => {
    expect(usableSpec(onlyCipher('nip04'), 'nip17')).toBe('nip04');
    expect(usableSpec(onlyCipher('nip44'), 'nip04')).toBe('nip17');
  });
});
