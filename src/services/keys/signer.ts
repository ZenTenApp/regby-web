/**
 * The browser side of a NIP-07 login: finding the extension and wording why
 * it cannot be used. The signer itself is the SDK's, and its key never
 * leaves the extension.
 */
import { RegbyError } from '@regby/sdk';
import type { RegbySigner } from '@regby/sdk/signers';
import { nip07Signer, type Nip07Provider } from '@regby/sdk/signers/nip07';

import { delay } from '@/lib/delay';

/** Why an installed extension was passed over, worded for the login screen. */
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

/** Why the SDK refused `provider`. It names no cause beyond `signer`, so
 *  this replays its checks, in its order, to word the login notice; a
 *  stopgap until `nip07Signer` tells its refusals apart. */
function refusalText(provider: Nip07Provider | undefined): string {
  if (provider === undefined) return 'No Nostr signer extension found in this browser.';
  if (!provider.nip04 && !provider.nip44) return 'Your signer extension supports neither NIP-44 nor NIP-04 encryption.';
  return 'Your signer extension gave a malformed public key.';
}

/**
 * Connect the NIP-07 extension. The SDK re-checks every event it signs, and
 * refuses an extension with neither NIP-44 nor NIP-04 or with a malformed
 * key; any other throw is the extension's own, such as the user declining.
 */
export async function extensionSigner(): Promise<RegbySigner> {
  const provider = window.nostr;
  try {
    return await nip07Signer(provider);
  } catch (err) {
    if (err instanceof RegbyError) throw new ExtensionError(refusalText(provider));
    throw err;
  }
}
