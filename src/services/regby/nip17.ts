/**
 * NIP-17 envelope, the client side of regby-middleware's `nip17.ts`: a kind 14
 * message, sealed (kind 13, signed by the sender, NIP-44 to the recipient) and
 * gift wrapped (kind 1059, signed by a one-time key). Relays see only who a
 * wrap is for; the sender, intent, code and pairing travel inside.
 *
 * As NIP-17 asks, every message is wrapped twice: once for the broker and once
 * for the sender, so the user's other NIP-17 clients show the request next to
 * the broker's replies.
 *
 * Two rules nostr-tools' `nip59` does not follow, and the broker relies on:
 *   - a wrap carries the message's real time, not one backdated up to two
 *     days: the broker reads only recent wraps;
 *   - opening checks the seal's signer and that it wrote the message, which
 *     `nip59.unwrapEvent` skips.
 */
import { encrypt as nip44Encrypt, getConversationKey } from 'nostr-tools/nip44';
import {
  finalizeEvent,
  generateSecretKey,
  getEventHash,
  getPublicKey,
  verifyEvent,
  type Event as NostrEvent,
  type EventTemplate,
  type VerifiedEvent,
} from 'nostr-tools/pure';

import { HEX_PUBKEY_RE, REGBY_MAX_EVENT_BYTES } from '@/config/regby';
import { wipe } from '@/lib/bytes';
import type { Cipher, Signer } from '@/services/keys/signer';

export const GIFT_WRAP_KIND = 1059;
const SEAL_KIND = 13;
const CHAT_KIND = 14;


/** The inner kind 14 message. Its `id` is recomputed here, never taken from the sender. */
export interface ChatMessage {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
}

type Unsigned = Omit<ChatMessage, 'id'>;

/** What a request's inner message carries; the sender and kind are filled in here. */
export interface MessageTemplate {
  created_at: number;
  tags: string[][];
  content: string;
}

function isTags(value: unknown): value is string[][] {
  return Array.isArray(value) && value.every((tag) => Array.isArray(tag) && tag.every((v) => typeof v === 'string'));
}

function isUnsigned(value: unknown): value is Unsigned {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.pubkey === 'string' &&
    HEX_PUBKEY_RE.test(v.pubkey) &&
    typeof v.created_at === 'number' &&
    Number.isSafeInteger(v.created_at) &&
    typeof v.kind === 'number' &&
    typeof v.content === 'string' &&
    isTags(v.tags)
  );
}

function isSigned(value: unknown): value is NostrEvent {
  if (!isUnsigned(value)) return false;
  const v = value as unknown as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.sig === 'string';
}

/**
 * The kind 14 for `template`, with its wraps' NIP-40 expiration on it too.
 * Relays read it on the wrap; a client that keeps opened messages, the sender
 * copy included, sees only the message. The seal stays bare: NIP-59 wants its
 * tags empty, which outweighs NIP-17's suggestion to repeat it there.
 */
function chatMessage(sender: string, template: MessageTemplate, wrapTags: readonly string[][]): ChatMessage {
  const expiration = wrapTags.filter((tag) => tag[0] === 'expiration');
  const unsigned: Unsigned = { ...template, tags: [...template.tags, ...expiration], kind: CHAT_KIND, pubkey: sender };
  return { ...unsigned, id: getEventHash(unsigned) };
}

/** The seal to sign: `sealed` is the message, already NIP-44 encrypted to the recipient. */
function sealTemplate(sealed: string, createdAt: number): EventTemplate {
  return { kind: SEAL_KIND, created_at: createdAt, tags: [], content: sealed };
}

/** Wrap a signed seal for `recipient` under a one-time key, wiped once used. */
function wrapSeal(seal: VerifiedEvent, recipient: string, wrapTags: readonly string[][]): VerifiedEvent {
  const oneTimeKey = generateSecretKey();
  try {
    return finalizeEvent(
      {
        kind: GIFT_WRAP_KIND,
        created_at: seal.created_at,
        tags: [['p', recipient], ...wrapTags],
        content: nip44Encrypt(JSON.stringify(seal), getConversationKey(oneTimeKey, recipient)),
      },
      oneTimeKey,
    );
  } finally {
    wipe(oneTimeKey);
  }
}

/** `message` sealed by the signer for `peer` alone and wrapped for them. */
async function sealAndWrap(
  signer: Signer,
  nip44: Cipher,
  message: ChatMessage,
  peer: string,
  wrapTags: readonly string[][],
): Promise<VerifiedEvent> {
  const sealed = await nip44.encrypt(peer, JSON.stringify(message));
  const seal = await signer.signEvent(sealTemplate(sealed, message.created_at));
  return wrapSeal(seal, peer, wrapTags);
}

/**
 * Seal `template` with the signer's key and wrap it for `recipient`. Returns
 * the wrap to publish, the message's id, which the reply names in `e`, and
 * `buildCopy`, which seals and wraps the same message for the signer:
 * NIP-17's sender copy. Built only when called, so an extension signer's
 * prompts for it can wait until the request is done with.
 */
export async function wrapMessage(
  signer: Signer,
  nip44: Cipher,
  recipient: string,
  template: MessageTemplate,
  wrapTags: readonly string[][],
): Promise<{ wrap: VerifiedEvent; id: string; buildCopy: () => Promise<VerifiedEvent> }> {
  const message = chatMessage(signer.pubkey, template, wrapTags);
  const wrap = await sealAndWrap(signer, nip44, message, recipient, wrapTags);
  return { wrap, id: message.id, buildCopy: () => sealAndWrap(signer, nip44, message, signer.pubkey, wrapTags) };
}

/** `wrapMessage`'s request wrap, for a key held here and without awaiting a signer: what `fitsRelays` measures. */
export function wrapWithKey(
  secretKey: Uint8Array,
  recipient: string,
  template: MessageTemplate,
  wrapTags: readonly string[][],
): VerifiedEvent {
  const message = chatMessage(getPublicKey(secretKey), template, wrapTags);
  const sealed = nip44Encrypt(JSON.stringify(message), getConversationKey(secretKey, recipient));
  return wrapSeal(finalizeEvent(sealTemplate(sealed, template.created_at), secretKey), recipient, wrapTags);
}

/**
 * Open a wrap addressed to `self` and return its message, or null unless the
 * seal is validly signed by `sender`, the message is a kind 14 `sender`
 * wrote, and it is addressed to `self` alone. The sender is checked before
 * the seal is opened, so a stranger's wrap costs one decrypt, not two.
 */
export async function openWrap(
  nip44: Cipher,
  wrap: NostrEvent,
  self: string,
  sender: string,
): Promise<ChatMessage | null> {
  // Nothing bigger than the relays' cap came through them: bound before any decrypt.
  if (wrap.kind !== GIFT_WRAP_KIND || wrap.content.length > REGBY_MAX_EVENT_BYTES) return null;
  try {
    const seal: unknown = JSON.parse(await nip44.decrypt(wrap.pubkey, wrap.content));
    if (!isSigned(seal) || seal.kind !== SEAL_KIND || seal.pubkey !== sender || !verifyEvent(seal)) return null;
    if (seal.content.length > REGBY_MAX_EVENT_BYTES) return null;
    const inner: unknown = JSON.parse(await nip44.decrypt(seal.pubkey, seal.content));
    if (!isUnsigned(inner) || inner.kind !== CHAT_KIND || inner.pubkey !== sender) return null;
    const recipients = inner.tags.filter((tag) => tag[0] === 'p');
    if (recipients.length !== 1 || recipients[0]?.[1] !== self) return null;
    const message: Unsigned = {
      pubkey: inner.pubkey,
      created_at: inner.created_at,
      kind: inner.kind,
      tags: inner.tags,
      content: inner.content,
    };
    return { ...message, id: getEventHash(message) };
  } catch {
    return null;
  }
}
