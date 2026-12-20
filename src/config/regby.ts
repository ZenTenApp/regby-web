/**
 * This deployment's ReGBY settings: which broker, which relays, and what the
 * broker was started with. The protocol itself, its limits and timeouts come
 * from `@regby/sdk`; a drift here is a request the broker or the relays
 * silently drop.
 */
import { brokerSources } from './broker-sources';

export { REGBY_BROKER_QUORUM, type BrokerSource } from './broker-sources';

/** This build's broker sources; a bad `VITE_REGBY_BROKER_NIP05` fails at load. */
export const REGBY_BROKER_SOURCES = brokerSources(import.meta.env.VITE_REGBY_BROKER_NIP05 ?? '', import.meta.env.MODE);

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
