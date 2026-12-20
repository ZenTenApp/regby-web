/**
 * This deployment's ReGBY settings: which broker, which relays, and what the
 * broker was started with. The protocol itself, its limits and timeouts come
 * from `@regby/sdk`; a drift here is a request the broker or the relays
 * silently drop.
 */
import { DEFAULT_BROKER_QUORUM, type BrokerSource } from '@regby/sdk/broker-key';
import { REGBY_BROKER_SOURCES as PRODUCTION_SOURCES, REGBY_STAGING_BROKER_SOURCES } from '@regby/sdk/relays';

/** Sources that must name the same key before the page talks to it. */
export const REGBY_BROKER_QUORUM = DEFAULT_BROKER_QUORUM;

/** Where the broker's key comes from: the SDK's reference sources, whole, so
 *  no env can name another broker; the Vite mode only picks which of the two.
 *  The page asks each on load and uses a key only once REGBY_BROKER_QUORUM of
 *  them name it. The production build asks production's; every other mode
 *  (staging, development, lan, test) asks staging's, so a local run never
 *  talks to the production broker. Index.html's CSP must let `connect-src`
 *  reach every NIP-05 domain. */
export const REGBY_BROKER_SOURCES: readonly BrokerSource[] =
  import.meta.env.MODE === 'production' ? PRODUCTION_SOURCES : REGBY_STAGING_BROKER_SOURCES;

/** The name the login card shows for the broker. */
export const REGBY_BROKER_LABEL = REGBY_BROKER_SOURCES[0]?.label ?? '';

/** Broker's `REGBY_CLOCK_SKEW_SECONDS`, which decides the countdown. Must
 *  match the deployed broker, which reads it from env. */
export const REGBY_CLOCK_SKEW_SECONDS = 30;

/** Operator-run DM relays: NIP-42 AUTH, `client` tag required. All take
 *  kind 4; `nip17` marks those that take a gift wrap from a one-time key,
 *  which dm3 refuses (probed 2026-11-29). */
export const REGBY_RELAYS: readonly { url: string; nip17: boolean }[] = [
  { url: 'wss://dm1.zentext.me', nip17: true },
  { url: 'wss://dm2.nostr.box', nip17: true },
  { url: 'wss://dm3.npub.cx', nip17: false },
];

/** NIP-89 `client` tag value; the DM relays refuse writes without one. */
export const CLIENT_NAME = 'regby-web';

/** The project's site; the wordmark links back to it. */
export const REGBY_SITE_URL = 'https://regby.org';
