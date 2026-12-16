/**
 * The ReGBY round-trip over the dedicated DM relays: send a request to the
 * broker and wait for the reply that names it in `e`.
 *
 * Requests go out in the client's spec (App picks it with `usableSpec`):
 * NIP-17 gift wraps (sealed with NIP-44) or NIP-04 kind 4s. The broker
 * answers in the spec it was asked in, so each request listens for its reply
 * in its own spec.
 *
 * One client per visit to a role; it owns the relay sockets and closes
 * them when the user leaves the role.
 */
import type { Event as NostrEvent, EventTemplate, VerifiedEvent } from 'nostr-tools/pure';
import type { SubCloser } from 'nostr-tools/abstract-pool';
import type { Filter } from 'nostr-tools/filter';
import { SimplePool } from 'nostr-tools/pool';

import {
  CLIENT_NAME,
  REGBY_EVENT_EXPIRY_SECONDS,
  REGBY_KIND,
  REGBY_MAX_EVENT_BYTES,
  REGBY_MIDDLEMAN_PUBKEY,
  REGBY_NOTICE_GRACE_MS,
  REGBY_RELAYS,
  REGBY_REQUEST_TIMEOUT_MS,
  RELAY_CONNECT_TIMEOUT_MS,
} from '@/config/regby';
import { delay } from '@/lib/delay';
import { errorMessage } from '@/lib/errors';
import type { Cipher, Signer } from '@/services/keys/signer';

import { GIFT_WRAP_KIND, openWrap, wrapMessage, type ChatMessage } from './nip17';
import {
  CODE_TAG,
  CONFLICT_INTENT,
  DELIVERED_INTENT,
  FAILURE_INTENTS,
  REPLY_INTENT,
  RegbyError,
  assertCodeTag,
  assertMintable,
  codeExpiresAt,
  isRegbyCode,
  normalizeRegbyCode,
  readPubkeyTag,
  readTag,
  type CodeNotice,
  type CodeNoticeListener,
  type FailureIntent,
  type RequestIntent,
  type TextCheck,
} from './protocol';

/** The DM spec requests travel in. */
export type DmSpec = 'nip04' | 'nip17';

/** The signer's cipher for `spec`, or null when it lacks it: NIP-17 seals with NIP-44. */
export function specCipher(signer: Signer, spec: DmSpec): Cipher | null {
  return spec === 'nip17' ? signer.nip44 : signer.nip04;
}

const OTHER_SPEC: Record<DmSpec, DmSpec> = { nip04: 'nip17', nip17: 'nip04' };

/** `preferred` when the signer can speak it, else the other one. A signer
 *  always has one of the two (see `extensionSigner`). */
export function usableSpec(signer: Signer, preferred: DmSpec): DmSpec {
  return specCipher(signer, preferred) === null ? OTHER_SPEC[preferred] : preferred;
}

/** A code the broker minted, and when it stops working. */
export interface MintedCode {
  code: string;
  /** Local epoch ms, mapped from the broker clock that decides expiry. */
  expiresAt: number;
  /**
   * Call `listener` with the broker's notices for this code: now, and again on
   * each new one while still listened for. Returns the unsubscribe.
   */
  watchNotices: (listener: CodeNoticeListener) => () => void;
  /** Stop listening for notices. */
  stop: () => void;
}

export interface RedeemedContent {
  content: string;
  /** Hex pubkey of the merchant that minted the code. */
  from: string;
}

interface Reply {
  content: string;
  tags: string[][];
  /** The reply's `created_at`: the broker clock, in seconds. */
  createdAt: number;
  /** Local epoch ms the reply arrived. */
  receivedAt: number;
}

interface SentRequest {
  reply: Promise<Reply>;
  createdAt: number;
  close: () => void;
}

/** A broker message, whichever spec carried it. */
interface BrokerMessage {
  tags: string[][];
  /** The broker clock, in seconds. */
  createdAt: number;
  /** The content as plain text: a kind 4's decrypted on demand, a NIP-17 message's as it came. */
  text: () => Promise<string>;
}

/** A request before either spec wraps it. */
interface RequestDraft {
  createdAt: number;
  /** `p` (the broker), `i` (the intent), then e.g. the redeem's code tag. */
  tags: string[][];
  plaintext: string;
  /** The tags relays read: on the kind 4 itself, or on the wrap. */
  relayTags: string[][];
}

/** A request ready to publish in one spec, and how its replies are found and read. */
interface OutgoingRequest {
  event: VerifiedEvent;
  /**
   * Builds NIP-17's sender copy: the same message wrapped for this key, so
   * the user's other clients show the request. Null for a kind 4, which its
   * author can read as it is.
   */
  buildCopy: (() => Promise<VerifiedEvent>) | null;
  /** What replies name in `e`: the kind 4's id, or the NIP-17 message's. */
  id: string;
  /** Where the replies show on the relays. */
  filter: Filter;
  /** A relay event as a broker message, or null when it is not one. */
  read: (event: NostrEvent) => Promise<BrokerMessage | null>;
}

/**
 * How far before a NIP-17 request's stamp to read wraps from. A wrap shows no
 * `e`, so replies are found by recipient and time. The broker stamps them by
 * its own clock, and this one can be at most about a minute ahead of the
 * relays': a request whose expiry lands past their 72 h cap is refused (see
 * `REGBY_EVENT_EXPIRY_SECONDS`). Two minutes covers that.
 */
const WRAP_LOOKBACK_SECONDS = 120;

/** Opened wraps kept per client; only the last few minutes' are read again. */
const OPENED_WRAPS_MAX = 256;

const AUTH_CHALLENGE_ATTEMPTS = 10;
const AUTH_CHALLENGE_POLL_MS = 100;
/** An extension signer can sit on an AUTH prompt forever; past this the relay
 *  is used unauthenticated rather than holding the whole request. */
const AUTH_TIMEOUT_MS = 15_000;

const nowSeconds = () => Math.floor(Date.now() / 1000);

function isFailureFor(request: RequestIntent, intent: string): intent is FailureIntent {
  return (FAILURE_INTENTS[request] as readonly string[]).includes(intent);
}

/** A promise plus its settle functions (`Promise.withResolvers` is newer than ES2022). */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Plaintext of a NIP-04 broker reply; `""` travels unencrypted. */
function openKind4(nip04: Cipher, content: string): Promise<string> {
  if (content === '') return Promise.resolve('');
  // The relays' event cap is their promise, not the event's: bound before decrypting.
  if (content.length > REGBY_MAX_EVENT_BYTES) return Promise.reject(new Error('oversized'));
  return nip04.decrypt(REGBY_MIDDLEMAN_PUBKEY, content);
}

/** A signer step (encrypt or sign) as a typed failure: an extension refusal
 *  or crash must not read as a broker problem. */
async function signerStep<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch {
    throw new RegbyError('signer');
  }
}

/** Resolve with `promise`, or reject with `timeout` after `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RegbyError('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class RegbyClient {
  readonly #signer: Signer;
  readonly #spec: DmSpec;
  readonly #pool = new SimplePool();
  readonly #onauth: (template: EventTemplate) => Promise<VerifiedEvent>;
  /**
   * Wraps opened so far, by id. Every pending NIP-17 request reads all wraps
   * to this key, so without this each would be decrypted once per request,
   * each decrypt a call into an extension signer.
   */
  readonly #openedWraps = new Map<string, Promise<ChatMessage | null>>();

  constructor(signer: Signer, spec: DmSpec) {
    this.#signer = signer;
    this.#spec = spec;
    this.#onauth = (template) => signer.signEvent(template);
  }

  /** Mint a code for `content`. */
  async mint(content: string): Promise<MintedCode> {
    assertMintable(content);
    let notices: readonly CodeNotice[] = [];
    const listeners = new Set<CodeNoticeListener>();
    const request = await this.#send('request_regby_code', content, {
      onNotice: (message) => {
        void this.#readNotice(message, content).then((notice) => {
          if (notice === null) return;
          // No dedupe: the pool already drops an event id it has seen from any relay.
          notices = [...notices, notice];
          for (const listener of listeners) listener(notices);
        });
      },
    });

    try {
      const reply = await request.reply;
      // The code travels only in its tag; the content is our own text echoed.
      const code = readTag(reply.tags, CODE_TAG);
      if (code === undefined || !isRegbyCode(code)) throw new RegbyError('malformed');
      const expiresAt = codeExpiresAt(request.createdAt, reply.createdAt, reply.receivedAt);
      // Keep the subscription for the notices, then let it go.
      const timer = setTimeout(request.close, expiresAt - Date.now() + REGBY_NOTICE_GRACE_MS);
      const stop = () => {
        clearTimeout(timer);
        request.close();
      };
      const watchNotices = (listener: CodeNoticeListener) => {
        listeners.add(listener);
        listener(notices);
        return () => {
          listeners.delete(listener);
        };
      };
      return { code, expiresAt, watchNotices, stop };
    } catch (err) {
      request.close();
      throw err;
    }
  }

  /** Redeem a code for the merchant's content. */
  async redeem(input: string): Promise<RedeemedContent> {
    const code = normalizeRegbyCode(input);
    if (code === null) throw new RegbyError('regby_code_not_found');
    // The broker reads the code from the tag alone; the content stays empty.
    const request = await this.#send('request_regby_content', '', { tags: [[CODE_TAG, code]] });
    try {
      const reply = await request.reply;
      assertCodeTag(reply.tags, code);
      // A success always names the merchant; one without it broke protocol.
      const from = readPubkeyTag(reply.tags, 'from');
      if (from === null) throw new RegbyError('malformed');
      return { content: reply.content, from };
    } finally {
      request.close();
    }
  }

  close(): void {
    this.#pool.destroy();
  }

  /**
   * Publish one request and hand back its reply. The subscription opens
   * before the publish so a fast reply cannot be missed; a stored one is
   * served on REQ anyway. `onNotice` sees every other message the broker
   * sends about this request.
   */
  async #send(
    intent: RequestIntent,
    plaintext: string,
    { tags = [], onNotice }: { tags?: string[][]; onNotice?: (message: BrokerMessage) => void } = {},
  ): Promise<SentRequest> {
    const cipher = specCipher(this.#signer, this.#spec);
    if (cipher === null) throw new RegbyError('signer');
    const relays = await this.#readyRelays(this.#spec);
    const createdAt = nowSeconds();
    const draft: RequestDraft = {
      createdAt,
      tags: [['p', REGBY_MIDDLEMAN_PUBKEY], ['i', intent], ...tags],
      plaintext,
      relayTags: [
        ['expiration', String(createdAt + REGBY_EVENT_EXPIRY_SECONDS)],
        ['client', CLIENT_NAME],
      ],
    };
    const request =
      this.#spec === 'nip17' ? await this.#wrapRequest(cipher, draft) : await this.#kind4Request(cipher, draft);

    const replied = deferred<Reply>();
    let answered = false;

    const onReply = (message: BrokerMessage) => {
      const replyIntent = readTag(message.tags, 'i');
      if (replyIntent === undefined) return;
      const failed = isFailureFor(intent, replyIntent);
      if (replyIntent !== REPLY_INTENT[intent] && !failed) {
        onNotice?.(message);
        return;
      }
      if (answered) return;
      answered = true;
      const receivedAt = Date.now();
      if (failed) {
        replied.reject(new RegbyError(replyIntent));
        return;
      }
      message.text().then(
        (text) => replied.resolve({ content: text, tags: message.tags, createdAt: message.createdAt, receivedAt }),
        () => replied.reject(new RegbyError('malformed')),
      );
    };

    const sub = this.#subscribeReplies(relays, request, onReply);
    const close = () => sub.close();
    // The broker can answer before the publish below settles, so the reply
    // must already be observed, or an early refusal is an unhandled rejection.
    const reply = withTimeout(replied.promise, REGBY_REQUEST_TIMEOUT_MS);
    reply.catch(() => undefined);

    const published = await Promise.allSettled(
      this.#pool.publish(relays, request.event, { onauth: this.#onauth }),
    );
    if (!published.some((result) => result.status === 'fulfilled')) {
      close();
      throw new RegbyError('not-published');
    }
    // Only for a request that went out, so no other client shows one that
    // never did; and only once its reply settles (answered, refused or timed
    // out), so an extension's prompts for the copy hold back neither the
    // request nor its answer.
    const { buildCopy } = request;
    if (buildCopy !== null) {
      const sendCopy = () => this.#publishCopy(relays, buildCopy);
      void reply.then(sendCopy, sendCopy);
    }

    return { reply, createdAt, close };
  }

  /** A NIP-04 kind 4 request. Empty content is never encrypted. */
  async #kind4Request(nip04: Cipher, draft: RequestDraft): Promise<OutgoingRequest> {
    const peer = REGBY_MIDDLEMAN_PUBKEY;
    const { plaintext } = draft;
    const content = plaintext === '' ? '' : await signerStep(() => nip04.encrypt(peer, plaintext));
    const event = await signerStep(() =>
      this.#signer.signEvent({
        kind: REGBY_KIND,
        created_at: draft.createdAt,
        content,
        tags: [...draft.tags, ...draft.relayTags],
      }),
    );
    return {
      event,
      buildCopy: null,
      id: event.id,
      filter: { kinds: [REGBY_KIND], authors: [peer], '#p': [this.#signer.pubkey], '#e': [event.id] },
      // The relay filter is not a trust boundary: the pool verified the
      // signature, so pin the author here (and the correlation, by the caller).
      read: (incoming) =>
        Promise.resolve(
          incoming.pubkey === peer
            ? { tags: incoming.tags, createdAt: incoming.created_at, text: () => openKind4(nip04, incoming.content) }
            : null,
        ),
    };
  }

  /** A NIP-17 request: the message sealed by the signer, wrapped by a one-time key. */
  async #wrapRequest(nip44: Cipher, draft: RequestDraft): Promise<OutgoingRequest> {
    const template = { created_at: draft.createdAt, tags: draft.tags, content: draft.plaintext };
    const { wrap, buildCopy, id } = await signerStep(() =>
      wrapMessage(this.#signer, nip44, REGBY_MIDDLEMAN_PUBKEY, template, draft.relayTags),
    );
    return {
      event: wrap,
      buildCopy,
      id,
      // A wrap shows neither author nor `e`: read every wrap to this key from
      // around the request, and keep those the broker sealed.
      filter: { kinds: [GIFT_WRAP_KIND], '#p': [this.#signer.pubkey], since: draft.createdAt - WRAP_LOOKBACK_SECONDS },
      read: async (incoming) => {
        const message = await this.#openWrapOnce(nip44, incoming);
        return message && { tags: message.tags, createdAt: message.created_at, text: () => Promise.resolve(message.content) };
      },
    };
  }

  /** Every broker message that names `request` in `e`, read in its spec. */
  #subscribeReplies(relays: string[], request: OutgoingRequest, onMessage: (message: BrokerMessage) => void): SubCloser {
    return this.#pool.subscribeMany(relays, request.filter, {
      onauth: this.#onauth,
      onevent: (incoming) => {
        void request.read(incoming).then((message) => {
          if (message !== null && message.tags.some((tag) => tag[0] === 'e' && tag[1] === request.id)) onMessage(message);
        });
      },
    });
  }

  /** Build and publish a sender copy. Only the user's other clients read it, so a refused prompt or relay costs the copy alone. */
  async #publishCopy(relays: string[], buildCopy: () => Promise<VerifiedEvent>): Promise<void> {
    const copy = await buildCopy().catch(() => null);
    if (copy === null) return;
    // It comes back on a reply filter. It is our own, never the broker's:
    // marked opened, it costs no extension decrypt.
    this.#rememberOpened(copy.id, Promise.resolve(null));
    await Promise.allSettled(this.#pool.publish(relays, copy, { onauth: this.#onauth }));
  }

  #openWrapOnce(nip44: Cipher, wrap: NostrEvent): Promise<ChatMessage | null> {
    const known = this.#openedWraps.get(wrap.id);
    if (known) return known;
    const opened = openWrap(nip44, wrap, this.#signer.pubkey, REGBY_MIDDLEMAN_PUBKEY);
    this.#rememberOpened(wrap.id, opened);
    return opened;
  }

  #rememberOpened(id: string, opened: Promise<ChatMessage | null>): void {
    this.#openedWraps.set(id, opened);
    // Oldest out first: a Map iterates in insertion order.
    const oldest = this.#openedWraps.size > OPENED_WRAPS_MAX ? this.#openedWraps.keys().next().value : undefined;
    if (oldest !== undefined) this.#openedWraps.delete(oldest);
  }

  /**
   * A delivered or conflict notice as the merchant sees it, or null when it is
   * neither or a delivered one names no customer. A delivered notice's content
   * is the text the broker says it delivered, checked against the text this
   * merchant sent: a broker serving the customer something else shows up here.
   */
  async #readNotice(message: BrokerMessage, sentText: string): Promise<CodeNotice | null> {
    const intent = readTag(message.tags, 'i');
    // A conflict names nobody and has no text to check.
    if (intent === CONFLICT_INTENT) return { redeemed: false };
    if (intent !== DELIVERED_INTENT) return null;
    const customer = readPubkeyTag(message.tags, 'to');
    if (customer === null) return null;
    const textCheck = await message.text().then(
      (text): TextCheck => (text === sentText ? 'same' : 'different'),
      (): TextCheck => 'unreadable',
    );
    return { customer, redeemed: true, textCheck };
  }

  /**
   * Connect and AUTH every relay the request's spec can use before reading. These relays answer an
   * unauthenticated REQ with an empty EOSE instead of an auth-required, so a
   * reactive `onauth` alone would never see the reply. Ported from
   * `chat/src/services/nostr/authed-pool.ts`.
   */
  async #readyRelays(spec: DmSpec): Promise<string[]> {
    const usable = REGBY_RELAYS.filter((relay) => relay.nip17 || spec === 'nip04');
    const results = await Promise.allSettled(
      usable.map(async ({ url }) => {
        await this.#authenticate(url);
        return url;
      }),
    );
    const ready = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    if (ready.length === 0) throw new RegbyError('no-relay');
    return ready;
  }

  /** Throws only when the relay cannot be reached. A relay that connects but
   *  will not AUTH is kept: a publish there may still be accepted. */
  async #authenticate(url: string): Promise<void> {
    const relay = await this.#pool.ensureRelay(url, { connectionTimeout: RELAY_CONNECT_TIMEOUT_MS });
    for (let attempt = 0; attempt < AUTH_CHALLENGE_ATTEMPTS; attempt += 1) {
      try {
        await withTimeout(relay.auth(this.#onauth), AUTH_TIMEOUT_MS);
        return;
      } catch (err) {
        // The challenge lands a beat after connect; anything else is a refusal.
        if (!errorMessage(err).includes('no challenge')) return;
        await delay(AUTH_CHALLENGE_POLL_MS);
      }
    }
  }
}
