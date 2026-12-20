import { describe, expect, it } from 'vitest';

import { REGBY_BROKER_PROFILES, REGBY_BROKER_QUORUM, brokerSources } from './broker-sources';

const nip05 = (address: string) => ({ kind: 'nip05', label: address, address });

describe('brokerSources', () => {
  const ALICE_RELAYS = ['wss://purplepag.es', 'wss://relay.primal.net', 'wss://relay.snort.social'];

  it('asks both NIP-05 names and, in production, Alice for ReGBY', () => {
    expect(brokerSources('regby@regby.org,regby@nostr.box', 'production')).toEqual([
      nip05('regby@regby.org'),
      nip05('regby@nostr.box'),
      {
        kind: 'profile',
        label: 'Alice for ReGBY',
        npub: 'npub1jttzggaszvtnky6mdkh89934ss9230xkddrzzkz0tw8yd5ksuryq2pvu3x',
        relays: ALICE_RELAYS,
      },
    ]);
  });

  it("asks the staging names and staging's own Alice", () => {
    expect(brokerSources(' regby-staging@regby.org , regby-staging@nostr.box ', 'staging')).toEqual([
      nip05('regby-staging@regby.org'),
      nip05('regby-staging@nostr.box'),
      {
        kind: 'profile',
        label: 'Alice for ReGBY Staging',
        npub: 'npub12qu4lrvzgahv5lmsn8pdx20fysz206fh2ga2fmd75kxehrhlluyqvq43tu',
        relays: ALICE_RELAYS,
      },
    ]);
  });

  it.each(['development', 'lan', 'test'])('asks the names alone in %s mode, which has no Alice', (mode) => {
    expect(brokerSources('regby@regby.org,regby@nostr.box', mode)).toEqual([
      nip05('regby@regby.org'),
      nip05('regby@nostr.box'),
    ]);
  });

  it('has an Alice only for the deployed modes', () => {
    expect(Object.keys(REGBY_BROKER_PROFILES).sort()).toEqual(['production', 'staging']);
  });

  it.each(['production', 'staging'])('takes one name in %s, where Alice is the second source', (mode) => {
    expect(brokerSources('regby@regby.org', mode)).toHaveLength(REGBY_BROKER_QUORUM);
  });

  it('refuses one name in a mode without an Alice: no quorum is possible', () => {
    expect(() => brokerSources('regby@regby.org', 'development')).toThrow(
      "VITE_REGBY_BROKER_NIP05 gives 1 source for the broker's key; 2 must agree",
    );
  });

  it.each([
    ['empty', ''],
    ['only commas', ' , '],
    ['a hex key', 'ab'.repeat(32)],
    ['an npub', 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6'],
    ['a name without a domain', 'regby@regby.org,regby@'],
    ['a URL', 'https://regby.org,regby@nostr.box'],
  ])('refuses a list that is %s', (_case, list) => {
    expect(() => brokerSources(list, 'production')).toThrow('VITE_REGBY_BROKER_NIP05 must list NIP-05 names');
  });
});
