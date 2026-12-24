import { nip19 } from 'nostr-tools';

/** The full bech32 npub, for copying. */
export function npub(hex: string): string {
  return nip19.npubEncode(hex);
}

/** `npub…wxyz`: the last four characters, enough to tell peers apart at a
 *  glance; bech32's `1` separator is dropped to keep it short. */
export function shortNpub(hex: string): string {
  return `npub…${npub(hex).slice(-4)}`;
}
