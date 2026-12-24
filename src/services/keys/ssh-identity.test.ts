/**
 * The same SSH key must derive the same identity here as in chat and
 * usdt-pay. The expected pubkeys are chat's own vectors
 * (`chat/src/services/ssh/ssh.test.ts`), which chat in turn pinned against
 * usdt-pay's original implementation.
 *
 * The login then always opens the zero card, `0000` as both the wallet and
 * the Card label, so its npub is the one chat and usdt-pay give the key only
 * when they too are given `0000` as both labels. Their default, no labels, is
 * the key's own npub, a different one. The zero card's vector pins that
 * mapping, since a change there moves every user to another npub.
 */
import { readFileSync } from 'node:fs';

import { getPublicKey } from 'nostr-tools/pure';
import { describe, expect, it } from 'vitest';

import { sshSecretKey } from './ssh-identity';
import { sshLoginRequest } from './ssh-login';

function fixture(name: string): string {
  return readFileSync(new URL(`../ssh/__fixtures__/${name}`, import.meta.url), 'utf8');
}

/** The key itself: no wallet, no Card, as chat's vectors are. */
function pubkeyOf(file: string, passphrase: string): string {
  return getPublicKey(sshSecretKey({ pem: fixture(file), passphrase, subaccount: '', cardLabel: '' }));
}

describe('SSH key to Nostr identity', () => {
  it('matches chat and usdt-pay for the reference key', () => {
    expect(pubkeyOf('encrypted-ed25519.pem', 'test-passphrase')).toBe(
      '7c52c14bcdcdbbaad867fab72e72dc290b8ddb924f360d428b2e4e550a51fe60',
    );
  });

  it('handles a non-ASCII passphrase', () => {
    expect(pubkeyOf('encrypted-unicode-ed25519.pem', 'pässwörd-ünïcode-✓')).toBe(
      'a24e9f79f075b39e1340bede97eef66cb431ddc919359efa91fbe33b2da5bfe6',
    );
  });

  it('logs in as Card `0000` of `meltify -s 0000`', () => {
    const request = sshLoginRequest({ pem: fixture('encrypted-ed25519.pem'), passphrase: 'test-passphrase' });
    expect(request).toMatchObject({ subaccount: '0000', cardLabel: '0000' });
    expect(getPublicKey(sshSecretKey(request))).toBe(
      '93a3b570070892a22693088314490cf8ca0831ffd88f661ce56ee56a3b3f1089',
    );
  });

  it('refuses a wrong passphrase', () => {
    expect(() => pubkeyOf('encrypted-ed25519.pem', 'nope')).toThrow(
      expect.objectContaining({ code: 'wrong-passphrase' }),
    );
  });

  it('refuses an unencrypted key', () => {
    expect(() => pubkeyOf('unencrypted-ed25519.pem', '')).toThrow(
      expect.objectContaining({ code: 'unencrypted-key' }),
    );
  });
});
