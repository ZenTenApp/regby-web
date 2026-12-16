/**
 * ReGBY wire constants. Each mirrors a value in regby-middleware or a limit
 * the dedicated DM relays enforce; a drift here is a request the broker or
 * the relays silently drop.
 */

export const HEX_PUBKEY_RE = /^[0-9a-f]{64}$/;

const rawMiddlemanPubkey: string = import.meta.env.VITE_REGBY_MIDDLEMAN_PUBKEY ?? '';
// Fail at load: a malformed key would otherwise die inside the NIP-04 ECDH.
if (!HEX_PUBKEY_RE.test(rawMiddlemanPubkey)) {
  throw new Error('VITE_REGBY_MIDDLEMAN_PUBKEY must be 64 lowercase hex chars (see .env.example)');
}
/** The broker's pubkey; every request is encrypted to it and every reply must be signed by it. */
export const REGBY_MIDDLEMAN_PUBKEY = rawMiddlemanPubkey;

/** Operator-run DM relays: NIP-42 AUTH, `client` tag required. All take
 *  kind 4; `nip17` marks those that take a gift wrap from a one-time key,
 *  which dm3 refuses (probed 2026-11-29). */
export const REGBY_RELAYS: readonly { url: string; nip17: boolean }[] = [
  { url: 'wss://dm1.zentext.me', nip17: true },
  { url: 'wss://dm2.nostr.box', nip17: true },
  { url: 'wss://dm3.npub.cx', nip17: false },
];

export const REGBY_KIND = 4;

/** NIP-89 `client` tag value; the DM relays refuse writes without one. */
export const CLIENT_NAME = 'regby-web';

/** Code length and its display grouping (four pairs, one colour each). */
export const REGBY_CODE_LENGTH = 8;
export const REGBY_CODE_GROUP = 2;

/** A code lives one minute from its broker-clamped anchor (see `codeExpiresAt`). */
export const REGBY_CODE_TTL_SECONDS = 60;

/** Broker's `REGBY_CLOCK_SKEW_SECONDS`: how far a request's `created_at` may
 *  sit from the broker clock before the broker re-anchors the code. Must match
 *  the deployed broker, which reads it from env. */
export const REGBY_CLOCK_SKEW_SECONDS = 30;

/** Relays cap NIP-40 expiration at 72 h; one minute under absorbs clock skew. */
export const REGBY_EVENT_EXPIRY_SECONDS = 72 * 60 * 60 - 60;

/** Broker's cheap first bound on plaintext characters; `fitsRelays` is the real limit. */
export const REGBY_MAX_CONTENT_CHARS = 4096;

/** The relays refuse an event whose JSON is over this many bytes. */
export const REGBY_MAX_EVENT_BYTES = 4096;

/** The broker's `client` tag, part of the size of every reply it sends. */
export const BROKER_CLIENT_NAME = 'regby-middleware';

/** How long to wait for the broker to answer a request. */
export const REGBY_REQUEST_TIMEOUT_MS = 20_000;

/** Keep listening for the merchant's notices (`regby_content_delivered`,
 *  `regby_conflict`) this long past expiry, so a redeem in the code's last
 *  second still reaches the merchant screen. */
export const REGBY_NOTICE_GRACE_MS = 30_000;

export const RELAY_CONNECT_TIMEOUT_MS = 6_000;
