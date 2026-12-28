/**
 * This deployment's ReGBY settings: which broker, which relays, and what the
 * broker was started with. The protocol itself, its limits and timeouts come
 * from `@regby/sdk`; a drift here is a request the broker or the relays
 * silently drop.
 */
import { DEFAULT_BROKER_QUORUM, type BrokerSource } from '@regby/sdk/broker-key';
import {
  REGBY_BROKER_SOURCES as PRODUCTION_SOURCES,
  REGBY_GUARDIAN as PRODUCTION_GUARDIAN,
  REGBY_STAGING_BROKER_SOURCES,
  REGBY_STAGING_GUARDIAN,
} from '@regby/sdk/relays';

interface Deployment {
  sources: readonly BrokerSource[];
  guardian: string;
}

/** The broker this build belongs to. The Vite mode only picks which of the
 *  two: the production build takes production's, every other mode (staging,
 *  development, lan, test) staging's, so a local run never talks to the
 *  production broker nor reports to its Guardian. */
const DEPLOYMENT: Deployment =
  import.meta.env.MODE === 'production'
    ? { sources: PRODUCTION_SOURCES, guardian: PRODUCTION_GUARDIAN }
    : { sources: REGBY_STAGING_BROKER_SOURCES, guardian: REGBY_STAGING_GUARDIAN };

/** Sources that must name the same key before the page talks to it. */
export const REGBY_BROKER_QUORUM = DEFAULT_BROKER_QUORUM;

/** Where the broker's key comes from: the SDK's reference sources, whole, so
 *  no env can name another broker. The page asks each on load and uses a key
 *  only once REGBY_BROKER_QUORUM of them name it. Index.html's CSP must let
 *  `connect-src` reach every NIP-05 domain. */
export const REGBY_BROKER_SOURCES = DEPLOYMENT.sources;

/** Who hears of problems with the broker's key: its Guardian profile, an npub. */
export const REGBY_GUARDIAN = DEPLOYMENT.guardian;

/** Whether Guardian also hears what goes wrong inside a role: failed calls,
 *  conflicts, text mismatches. Off for now. A broker that did not answer in
 *  time is reported either way (`createClient`). */
export const REPORT_ROLE_ERRORS: boolean = false;

/** The name the login card shows for the broker. */
export const REGBY_BROKER_LABEL = REGBY_BROKER_SOURCES[0]?.label ?? '';

/** Broker's `REGBY_CLOCK_SKEW_SECONDS`, which decides the countdown. Must
 *  match the deployed broker, which reads it from env. */
export const REGBY_CLOCK_SKEW_SECONDS = 30;

/** Operator-run DM relays: NIP-42 AUTH, `client` tag required. All take
 *  kind 4; `nip17` marks those meant to take a gift wrap from a one-time key.
 *  dm1 refuses one until its config is fixed (probed 2026-12-23), and stays
 *  marked so NIP-17 lands there once it is. */
export const REGBY_RELAYS: readonly { url: string; nip17: boolean }[] = [
  { url: 'wss://dm1.zentext.me', nip17: true },
  { url: 'wss://dm2.nostr.box', nip17: true },
  { url: 'wss://dm3.npub.cx', nip17: true },
];

/** NIP-89 `client` tag value; the DM relays refuse writes without one. */
export const CLIENT_NAME = 'regby-web';

/** The project's site; the wordmark links back to it. */
export const REGBY_SITE_URL = 'https://regby.org';
