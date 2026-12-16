/**
 * ReGBY wire vocabulary, app side. Mirrors regby-middleware `src/protocol.ts`
 * (see its docs/protocol.md). The reply intent decides the outcome, never the
 * content: a success may carry empty content, and a failure carries none.
 */
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';

import {
  BROKER_CLIENT_NAME,
  HEX_PUBKEY_RE,
  REGBY_CLOCK_SKEW_SECONDS,
  REGBY_CODE_LENGTH,
  REGBY_CODE_TTL_SECONDS,
  REGBY_MAX_CONTENT_CHARS,
  REGBY_MAX_EVENT_BYTES,
} from '@/config/regby';
import { utf8, wipe } from '@/lib/bytes';

import { wrapWithKey } from './nip17';

export type RequestIntent = 'request_regby_code' | 'request_regby_content';

/** Success reply per request. */
export const REPLY_INTENT = {
  request_regby_code: 'regby_code',
  request_regby_content: 'regby_content',
} as const satisfies Record<RequestIntent, string>;

/**
 * Unsolicited notice to the merchant that its code was redeemed, naming the
 * customer who got the text (`to`). Its content is the text the broker
 * delivered. Sent once per code.
 */
export const DELIVERED_INTENT = 'regby_content_delivered';

/**
 * Someone else already redeemed the code, inside its minute. Sent to the
 * merchant once per refused customer, bare: no `to`, empty content. The
 * warning on screen is the app's own. The customer gets the plain
 * `regby_code_already_redeemed` failure. A security signal: whoever was first
 * may have read the code off the merchant's screen, so the merchant screen
 * warns loudly.
 */
export const CONFLICT_INTENT = 'regby_conflict';

/** Failure replies per request. An intent missing here never matches and the
 *  user waits out the timeout, so keep it in step with the broker. */
export const FAILURE_INTENTS = {
  request_regby_code: ['regby_code_busy'],
  request_regby_content: [
    'regby_code_not_found',
    'regby_code_expired',
    'regby_code_already_redeemed',
    'regby_code_locked',
  ],
} as const satisfies Record<RequestIntent, readonly string[]>;

export type FailureIntent = (typeof FAILURE_INTENTS)[RequestIntent][number];

/** Everything that can stop a ReGBY round-trip, broker refusals included. */
export type RegbyErrorReason =
  | FailureIntent
  | 'too-long'
  | 'binary'
  | 'no-relay'
  | 'not-published'
  | 'timeout'
  | 'malformed'
  | 'signer';

/** A refused redeem leaves nothing to retry with that code, whichever
 *  refusal it was; the redeem screen's title tells them apart. */
const NEW_CODE_TEXT = 'Request and enter new code.';

/** Our own text for every reason. The broker sends no text, by design. */
export const REGBY_ERROR_TEXT: Record<RegbyErrorReason, string> = {
  regby_code_busy: 'ReGBY is busy right now. Try again in a moment.',
  regby_code_not_found: NEW_CODE_TEXT,
  regby_code_expired: NEW_CODE_TEXT,
  regby_code_already_redeemed: NEW_CODE_TEXT,
  regby_code_locked: NEW_CODE_TEXT,
  'too-long': 'This text is too long for ReGBY. Shorten it and try again.',
  binary: 'This text contains characters ReGBY cannot carry.',
  'no-relay': 'Could not reach the ReGBY relays. Check your connection.',
  'not-published': 'No relay accepted the request. Try again.',
  timeout: 'ReGBY did not answer in time. Try again.',
  malformed: 'ReGBY sent an answer this app could not read.',
  signer: 'Your key could not sign or encrypt the request. Try again.',
};

export class RegbyError extends Error {
  override readonly name = 'RegbyError';
  readonly reason: RegbyErrorReason;

  constructor(reason: RegbyErrorReason) {
    super(REGBY_ERROR_TEXT[reason]);
    this.reason = reason;
  }
}

/** Why a ReGBY call failed; anything not ours reads as an unreadable answer. */
export function regbyErrorReason(err: unknown): RegbyErrorReason {
  return err instanceof RegbyError ? err.reason : 'malformed';
}

export function regbyErrorText(err: unknown): string {
  return REGBY_ERROR_TEXT[regbyErrorReason(err)];
}

const CODE_RE = new RegExp(`^\\d{${REGBY_CODE_LENGTH}}$`);

/** Exactly the wire form of a code: eight digits, nothing else. */
export function isRegbyCode(value: string): boolean {
  return CODE_RE.test(value);
}

/**
 * The bare digits of a typed or pasted code, or null. Whitespace is
 * the only separator tolerated, since the merchant screen shows spaced pairs;
 * a dash or dot would let a pasted date read as a code.
 */
export function normalizeRegbyCode(input: string): string | null {
  const digits = input.replace(/\s+/g, '');
  return isRegbyCode(digits) ? digits : null;
}

/** The broker silently drops content with these (raw bytes decoded as text);
 *  same class as the broker's `BINARY_RE`. */
const BINARY_RE = /[\u0000-\u0008\u000E-\u001F\uFFFD]/;

/** JSON bytes of the largest reply carrying `content`, built as the broker's
 *  `fitsRelays` builds it: `regby_content_delivered` as a NIP-17 wrap. */
function largestReplyBytes(content: string): number {
  const key = generateSecretKey();
  try {
    const pubkey = getPublicKey(key);
    const now = Math.floor(Date.now() / 1000);
    const tags = [['p', pubkey], ['e', pubkey], ['i', DELIVERED_INTENT], [CODE_TAG, '00000000'], ['to', pubkey]];
    const relayTags = [['expiration', String(now)], ['client', BROKER_CLIENT_NAME]];
    return utf8(JSON.stringify(wrapWithKey(key, pubkey, { created_at: now, tags, content }, relayTags))).length;
  } finally {
    wipe(key);
  }
}

/** The most JSON bytes a text may take; found on first use, see `fitsRelays`. */
let maxTextJsonBytes: number | null = null;

/**
 * Whether every reply carrying `content` fits the relays, as the broker
 * decides it. That reply's size depends on nothing but the text's JSON byte
 * length (keys, ids and stamps are fixed width; NIP-44 pads in steps), so the
 * threshold is found once by bisection and each check is a comparison, cheap
 * enough to run as the merchant types. Line breaks, quotes and non-ASCII text
 * count for the bytes they take.
 */
export function fitsRelays(content: string): boolean {
  if (maxTextJsonBytes === null) {
    let fits = 0;
    let fails = REGBY_MAX_EVENT_BYTES;
    while (fails - fits > 1) {
      const mid = Math.floor((fits + fails) / 2);
      if (largestReplyBytes('x'.repeat(mid)) <= REGBY_MAX_EVENT_BYTES) fits = mid;
      else fails = mid;
    }
    // `JSON.stringify` of `fits` ASCII letters adds the two quotes.
    maxTextJsonBytes = fits + 2;
  }
  return utf8(JSON.stringify(content)).length <= maxTextJsonBytes;
}

/** Throw the reason the broker would drop this content, before sending it.
 *  Empty content is valid. The request itself is always smaller than the
 *  reply measured here, so it needs no size check of its own. */
export function assertMintable(content: string): void {
  if (BINARY_RE.test(content)) throw new RegbyError('binary');
  if (content.length > REGBY_MAX_CONTENT_CHARS || !fitsRelays(content)) throw new RegbyError('too-long');
}

/** Plaintext tag carrying the code, the only place it travels: the broker sets
 *  it on its replies (the merchant reads the minted code from it), and the app
 *  on the customer's redeem request, whose content is empty. */
export const CODE_TAG = 'regby_code';

export function readTag(tags: readonly string[][], name: string): string | undefined {
  return tags.find((tag) => tag[0] === name)?.[1];
}

/** The broker repeats the code as a plaintext `regby_code` tag on every reply
 *  about one; a mismatch means the reply is not about this code. An absent
 *  tag is tolerated for brokers that predate it. */
export function assertCodeTag(tags: readonly string[][], code: string): void {
  const tagged = readTag(tags, CODE_TAG);
  if (tagged !== undefined && tagged !== code) throw new RegbyError('malformed');
}

/** The broker's `clampStart`, line for line: where a code's minute starts. */
function clampStart(createdAt: number, brokerNow: number): number {
  if (createdAt > brokerNow + REGBY_CLOCK_SKEW_SECONDS) return brokerNow;
  if (createdAt < brokerNow - REGBY_CLOCK_SKEW_SECONDS) return brokerNow - REGBY_CLOCK_SKEW_SECONDS;
  return createdAt;
}

/**
 * Local epoch ms at which the broker stops honouring a code. The broker
 * judges expiry on its own clock, from the request's `created_at` clamped
 * into its skew window, so the device clock alone would show a countdown
 * that ends before or after the code does. The reply's `created_at` floors
 * the broker clock, putting the real broker time up to a second past it on
 * arrival; one second off the end covers that, leaving only relay delay on
 * the reply to run late.
 */
export function codeExpiresAt(requestCreatedAt: number, brokerNow: number, receivedAtMs: number): number {
  const secondsLeft = clampStart(requestCreatedAt, brokerNow) + REGBY_CODE_TTL_SECONDS - brokerNow - 1;
  return receivedAtMs + secondsLeft * 1000;
}

/** Whether content has nothing to show. Whitespace-only counts, so the
 *  merchant's QR and the customer's view agree on what "empty" means. */
export function isBlankContent(content: string): boolean {
  return content.trim() === '';
}

/** Whether a notice's echoed text is the text the merchant sent. `unreadable`
 *  when it would not decrypt, so a refused decrypt is not read as tampering. */
export type TextCheck = 'same' | 'different' | 'unreadable';

/**
 * One notice the broker sent about a minted code: the customer who got the
 * text (`DELIVERED_INTENT`, `redeemed`), named and with the echoed text
 * checked, or one refused after it (`CONFLICT_INTENT`), which names nobody and
 * carries no content.
 */
export type CodeNotice =
  | {
      redeemed: true;
      /** Hex pubkey of the customer who got the text. */
      customer: string;
      textCheck: TextCheck;
    }
  | { redeemed: false };

/** Receives a code's whole notice list, in arrival order, on each change. */
export type CodeNoticeListener = (notices: readonly CodeNotice[]) => void;

/** A pairing tag's pubkey, or null when absent or not hex. */
export function readPubkeyTag(tags: readonly string[][], name: string): string | null {
  const value = readTag(tags, name);
  return value !== undefined && HEX_PUBKEY_RE.test(value) ? value : null;
}

/** Hidden and bidi characters used to spoof displayed text. */
const HIDDEN_CHARS_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** Redeemed content as it is safe to display, plus whether anything was hidden.
 *  Copy still hands over the original text verbatim. */
export function displayableContent(content: string): { text: string; hadHidden: boolean } {
  const text = content.replace(HIDDEN_CHARS_RE, '');
  return { text, hadHidden: text.length !== content.length };
}
