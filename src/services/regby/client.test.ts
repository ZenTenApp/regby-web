import { createRegbyClient, type RegbyClient } from '@regby/sdk/client';
import { createGuardianReporter, type GuardianReporter } from '@regby/sdk/guardian';
import { generateLocalSigner, type RegbySigner } from '@regby/sdk/signers';
import { describe, expect, it, vi } from 'vitest';

import { CLIENT_NAME, REGBY_CLOCK_SKEW_SECONDS, REGBY_GUARDIAN, REGBY_RELAYS } from '@/config/regby';

import { createClient, createReporter, envelopeCipher, relaysFor, usableEnvelope } from './client';

// Only the options the app hands the SDK are under test here; App.test.tsx
// runs real clients against the SDK's memory relays and fake broker.
vi.mock('@regby/sdk/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@regby/sdk/client')>()),
  createRegbyClient: vi.fn(() => ({ pubkey: 'stub' }) as unknown as RegbyClient),
}));

const REPORTER: GuardianReporter = { report: () => undefined, close: () => undefined };

vi.mock('@regby/sdk/guardian', () => ({ createGuardianReporter: vi.fn(() => REPORTER) }));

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

describe('createClient', () => {
  // No reporter among the options: Guardian hears of the broker's key alone.
  it.each(['nip04', 'nip17'] as const)('wires a %s client to this deployment and the resolved broker', (envelope) => {
    const signer = generateLocalSigner();
    const broker = 'ab'.repeat(32);
    const client = createClient(signer, envelope, broker, REPORTER);
    expect(createRegbyClient).toHaveBeenLastCalledWith({
      signer,
      envelope,
      broker: { pubkey: broker, clockSkewSeconds: REGBY_CLOCK_SKEW_SECONDS },
      relays: relaysFor(envelope),
      clientName: CLIENT_NAME,
    });
    expect(client).toBe(vi.mocked(createRegbyClient).mock.results.at(-1)?.value);
  });
});

describe('createReporter', () => {
  it("reports to this build's Guardian, over the relays that take gift wraps", () => {
    const signer = generateLocalSigner();
    expect(createReporter(signer)).toBe(REPORTER);
    expect(createGuardianReporter).toHaveBeenLastCalledWith({
      signer,
      guardian: REGBY_GUARDIAN,
      relays: relaysFor('nip17'),
      clientName: CLIENT_NAME,
      appVersion: __APP_VERSION__,
    });
  });
});
