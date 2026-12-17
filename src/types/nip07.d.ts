/** NIP-07 browser signer (Alby, nos2x, ...), as far as the SDK uses it. */
import type { Nip07Provider } from '@regby/sdk/signers/nip07';

declare global {
  interface Window {
    nostr?: Nip07Provider;
  }
}
