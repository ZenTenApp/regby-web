/**
 * The same SSH key must be the same npub here as in chat and usdt-pay. The
 * expected pubkeys are chat's own vectors (`chat/src/services/ssh/ssh.test.ts`),
 * which chat in turn pinned against usdt-pay's original implementation. The
 * login then names a wallet and Card with the passphrase; its vector pins
 * that mapping, since a change there moves every user to another npub.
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

  it('logs in as the Card of `meltify -s <passphrase>`, named by the passphrase', () => {
    const request = sshLoginRequest({ pem: fixture('encrypted-ed25519.pem'), passphrase: 'test-passphrase' });
    expect(request).toMatchObject({ subaccount: 'test-passphrase', cardLabel: 'test-passphrase' });
    expect(getPublicKey(sshSecretKey(request))).toBe(
      '88e117bc59c14f868360d8fc99b03316c57b74e4f0c77446a6b26ff6f5bd4d61',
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
