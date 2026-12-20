/**
 * Where the broker's key comes from. Nothing pins it: the page asks every
 * source on load and uses a key only once REGBY_BROKER_QUORUM of them name it
 * (`@regby/sdk/broker-key`). Free of `import.meta.env`, so vite.config checks
 * a build's sources with the same code the page runs.
 */
import { DEFAULT_BROKER_QUORUM, type BrokerSource } from '@regby/sdk/broker-key';
import { REGBY_BROKER_SOURCES, REGBY_STAGING_BROKER_SOURCES } from '@regby/sdk/relays';
import { NIP05_REGEX } from 'nostr-tools/nip05';

export type { BrokerSource };

/** Sources that must name the same key before the page talks to it. */
export const REGBY_BROKER_QUORUM = DEFAULT_BROKER_QUORUM;

type ProfileSource = Extract<BrokerSource, { kind: 'profile' }>;

const profileIn = (sources: readonly BrokerSource[]): ProfileSource | undefined =>
  sources.find((source): source is ProfileSource => source.kind === 'profile');

/** "Alice for ReGBY" profiles, kept only to name a broker's npub in their
 *  `about`, by the Vite mode whose broker they name. Hardcoded in the SDK's
 *  reference sources, so no env can swap one in; a mode without one
 *  (development, test) asks the names alone. */
export const REGBY_BROKER_PROFILES: Readonly<Partial<Record<string, ProfileSource>>> = {
  production: profileIn(REGBY_BROKER_SOURCES),
  staging: profileIn(REGBY_STAGING_BROKER_SOURCES),
};

/** A build's sources: the NIP-05 names in `nip05List` (comma-separated, the
 *  first is the name shown), plus the Alice profile for `mode`, if any.
 *  Index.html's CSP must let `connect-src` reach every name's domain.
 *  Throws on a list that is malformed or too short to reach the quorum. */
export function brokerSources(nip05List: string, mode: string): BrokerSource[] {
  const names = nip05List
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  if (names.length === 0 || names.some((name) => !NIP05_REGEX.test(name))) {
    throw new Error(
      'VITE_REGBY_BROKER_NIP05 must list NIP-05 names like regby@regby.org,regby@nostr.box (see .env.example)',
    );
  }
  const sources: BrokerSource[] = names.map((address) => ({ kind: 'nip05', label: address, address }));
  const profile = REGBY_BROKER_PROFILES[mode];
  if (profile !== undefined) sources.push(profile);
  if (sources.length < REGBY_BROKER_QUORUM) {
    throw new Error(
      `VITE_REGBY_BROKER_NIP05 gives ${sources.length} source for the broker's key; ${REGBY_BROKER_QUORUM} must agree`,
    );
  }
  return sources;
}
