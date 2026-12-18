/**
 * A NIP-07 extension for tests: `window.nostr` backed by a local key, so the
 * app's extension path runs against real signatures and ciphers.
 */
import type { Nip07Provider } from '@regby/sdk/signers/nip07';
import { generateLocalSigner, type LocalSigner } from '@regby/sdk/signers';
import { vi, type Mock } from 'vitest';

export interface FakeExtension {
  provider: Nip07Provider;
  signer: LocalSigner;
  /** The login prompt: called once per approval the app asks for. */
  getPublicKey: Mock<() => Promise<string>>;
}

interface FakeExtensionOptions {
  /** Leave out a cipher, as some extensions do. */
  without?: 'nip04' | 'nip44' | 'both';
  /** Replace the login prompt, e.g. to decline or never answer. */
  getPublicKey?: () => Promise<string>;
}

export function fakeExtension({ without, getPublicKey }: FakeExtensionOptions = {}): FakeExtension {
  const signer = generateLocalSigner();
  const prompt = vi.fn(getPublicKey ?? (() => Promise.resolve(signer.pubkey)));
  const provider: Nip07Provider = {
    getPublicKey: prompt,
    signEvent: (template) => signer.signEvent(template),
    ...(without === 'nip04' || without === 'both' ? {} : { nip04: signer.nip04 }),
    ...(without === 'nip44' || without === 'both' ? {} : { nip44: signer.nip44 }),
  };
  return { provider, signer, getPublicKey: prompt };
}

/** Installs `provider` as `window.nostr`; the setup file's `unstubAllGlobals` removes it. */
export function installExtension(provider: Nip07Provider): void {
  vi.stubGlobal('nostr', provider);
}
