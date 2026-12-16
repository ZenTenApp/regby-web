/**
 * The one identity a session signs, encrypts and decrypts with, behind a
 * single interface whatever the login method. A local key (generated or
 * SSH-derived) lives only in this closure; a NIP-07 key never leaves the
 * extension.
 */
import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'nostr-tools/pure';
import type { EventTemplate, VerifiedEvent } from 'nostr-tools/pure';
import { decrypt as nip04Decrypt, encrypt as nip04Encrypt } from 'nostr-tools/nip04';
import { decrypt as nip44Decrypt, encrypt as nip44Encrypt, getConversationKey } from 'nostr-tools/nip44';

import { wipe } from '@/lib/bytes';
import { delay } from '@/lib/delay';

/** One encryption scheme between this key and a peer. */
export interface Cipher {
  encrypt(peer: string, plaintext: string): Promise<string>;
  decrypt(peer: string, ciphertext: string): Promise<string>;
}

export interface Signer {
  readonly pubkey: string;
  signEvent(template: EventTemplate): Promise<VerifiedEvent>;
  /** NIP-04, for kind 4 requests and replies. */
  nip04: Cipher | null;
  /** NIP-44, for NIP-17 seals; null when an extension lacks it. */
  nip44: Cipher | null;
  /** Zero the local key. A no-op for an extension. */
  dispose(): void;
}

/** Takes ownership of `secretKey`; `dispose` wipes it. */
/** A key held in this page: both ciphers, always. */
export type LocalSigner = Signer & { nip04: Cipher; nip44: Cipher };

export function localSigner(secretKey: Uint8Array): LocalSigner {
  const pubkey = getPublicKey(secretKey);
  return {
    pubkey,
    signEvent: (template) => Promise.resolve(finalizeEvent(template, secretKey)),
    nip04: {
      encrypt: (peer, plaintext) => Promise.resolve(nip04Encrypt(secretKey, peer, plaintext)),
      decrypt: (peer, ciphertext) => Promise.resolve(nip04Decrypt(secretKey, peer, ciphertext)),
    },
    nip44: {
      encrypt: (peer, plaintext) => Promise.resolve(nip44Encrypt(plaintext, getConversationKey(secretKey, peer))),
      decrypt: (peer, ciphertext) => Promise.resolve(nip44Decrypt(ciphertext, getConversationKey(secretKey, peer))),
    },
    dispose: () => wipe(secretKey),
  };
}

/** A fresh throwaway identity for this tab only. */
export function generatedSigner(): Signer {
  return localSigner(generateSecretKey());
}

export class ExtensionError extends Error {
  override readonly name = 'ExtensionError';
}

/** How long past page load to keep looking: each extension injects
 *  `window.nostr` from its own content script, on its own schedule. */
const EXTENSION_GRACE_MS = 300;
const EXTENSION_POLL_MS = 50;
/** Login waits on detection, so a page load stalled on a slow resource
 *  must not keep the role buttons disabled. */
const LOAD_WAIT_MAX_MS = 2_000;

/** Whether a NIP-07 extension is installed. A single check at startup can run
 *  before the extension injects, which would put its user on a demo key. */
export async function detectExtension(): Promise<boolean> {
  if (window.nostr !== undefined) return true;
  if (document.readyState !== 'complete') {
    const loaded = new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    await Promise.race([loaded, delay(LOAD_WAIT_MAX_MS)]);
  }
  const deadline = Date.now() + EXTENSION_GRACE_MS;
  while (window.nostr === undefined && Date.now() < deadline) await delay(EXTENSION_POLL_MS);
  return window.nostr !== undefined;
}

/**
 * Connect a NIP-07 extension. It needs NIP-44 (for NIP-17) or NIP-04, and
 * re-verifies every signature it hands back: an extension is another program,
 * and a bad signature would only surface as a relay silently dropping the
 * request.
 */
export async function extensionSigner(): Promise<Signer> {
  const nostr = window.nostr;
  if (!nostr) throw new ExtensionError('No Nostr signer extension found in this browser.');
  const nip04 = nostr.nip04 ?? null;
  const nip44 = nostr.nip44 ?? null;
  if (!nip04 && !nip44) {
    throw new ExtensionError('Your signer extension supports neither NIP-44 nor NIP-04 encryption.');
  }
  const pubkey = await nostr.getPublicKey();
  return {
    pubkey,
    signEvent: async (template) => {
      const event = await nostr.signEvent(template);
      if (event.pubkey !== pubkey || !verifyEvent(event)) {
        throw new ExtensionError('The signer extension returned an invalid signature.');
      }
      return event;
    },
    nip04,
    nip44,
    dispose: () => undefined,
  };
}
