import { describe, expect, it } from 'vitest';

import { npub, shortNpub } from './npub';

// NIP-19's own example key.
const HEX = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
const NPUB = 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6';

describe('npub', () => {
  it('bech32-encodes a hex pubkey', () => {
    expect(npub(HEX)).toBe(NPUB);
  });

  it('shortens to the prefix and the last four characters', () => {
    expect(shortNpub(HEX)).toBe('npub…h6w6');
  });
});
