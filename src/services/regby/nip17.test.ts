import { describe, expect, it } from 'vitest';
import { decrypt as nip44Decrypt, encrypt as nip44Encrypt, getConversationKey } from 'nostr-tools/nip44';
import { createWrap, unwrapEvent } from 'nostr-tools/nip59';
import { finalizeEvent, generateSecretKey, getEventHash, getPublicKey, type Event as NostrEvent } from 'nostr-tools/pure';

import { localSigner, type Signer } from '@/services/keys/signer';

import { GIFT_WRAP_KIND, openWrap, wrapMessage } from './nip17';

const BROKER_SK = generateSecretKey();
const BROKER = getPublicKey(BROKER_SK);
const NOW = 1_795_000_000;

function client() {
  const secretKey = generateSecretKey();
  const signer = localSigner(secretKey);
  return { secretKey, signer, nip44: signer.nip44 };
}

/** A message sealed by `sealKey` and wrapped for `recipient`, with none of `wrapMessage`'s checks. */
function brokerWrap(recipient: string, inner: Record<string, unknown>, sealKey = BROKER_SK): NostrEvent {
  const seal = finalizeEvent(
    {
      kind: 13,
      created_at: NOW,
      tags: [],
      content: nip44Encrypt(JSON.stringify(inner), getConversationKey(sealKey, recipient)),
    },
    sealKey,
  );
  return createWrap(seal, recipient);
}

function reply(recipient: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pubkey: BROKER,
    created_at: NOW,
    kind: 14,
    tags: [['p', recipient], ['e', 'a'.repeat(64)], ['i', 'regby_content']],
    content: 'the text',
    ...overrides,
  };
}

describe('wrapMessage', () => {
  const REQUEST = { created_at: NOW, tags: [['p', BROKER], ['i', 'request_regby_code']], content: 'hello' };

  it('seals with the signer, wraps with a one-time key, at the real time', async () => {
    const { signer, nip44 } = client();
    const { wrap, id } = await wrapMessage(signer, nip44, BROKER, REQUEST, [['client', 'regby-web']]);

    expect(wrap.kind).toBe(GIFT_WRAP_KIND);
    expect(wrap.created_at).toBe(NOW);
    expect(wrap.pubkey).not.toBe(signer.pubkey);
    expect(wrap.tags).toEqual([['p', BROKER], ['client', 'regby-web']]);

    const message = unwrapEvent(wrap, BROKER_SK);
    expect(message.pubkey).toBe(signer.pubkey);
    expect(message.kind).toBe(14);
    expect(message.tags).toEqual(REQUEST.tags);
    expect(message.content).toBe('hello');
    expect(id).toBe(message.id);
  });

  it('wraps the same message for the sender too, under its own one-time key', async () => {
    const { secretKey, signer, nip44 } = client();
    const { wrap, id, buildCopy } = await wrapMessage(signer, nip44, BROKER, REQUEST, [['client', 'regby-web']]);
    const copy = await buildCopy();

    expect(copy.kind).toBe(GIFT_WRAP_KIND);
    expect(copy.created_at).toBe(NOW);
    expect(copy.pubkey).not.toBe(signer.pubkey);
    expect(copy.pubkey).not.toBe(wrap.pubkey);
    expect(copy.tags).toEqual([['p', signer.pubkey], ['client', 'regby-web']]);

    // What any NIP-17 client of the sender reads: the request as sent, broker in `p`.
    const message = unwrapEvent(copy, secretKey);
    expect(message.pubkey).toBe(signer.pubkey);
    expect(message.kind).toBe(14);
    expect(message.tags).toEqual(REQUEST.tags);
    expect(message.content).toBe('hello');
    expect(message.id).toBe(id);
  });

  it("repeats the wrap's expiration on the message, for broker and copy alike; the seal stays bare", async () => {
    const { secretKey, signer, nip44 } = client();
    const expiration = ['expiration', String(NOW + 60)];
    const wrapTags = [expiration, ['client', 'regby-web']];
    const { wrap, id, buildCopy } = await wrapMessage(signer, nip44, BROKER, REQUEST, wrapTags);

    const message = unwrapEvent(wrap, BROKER_SK);
    expect(message.tags).toEqual([...REQUEST.tags, expiration]);
    expect(message.id).toBe(id);
    expect(unwrapEvent(await buildCopy(), secretKey).tags).toEqual([...REQUEST.tags, expiration]);

    // NIP-59: a seal carries no tags.
    const seal: unknown = JSON.parse(nip44Decrypt(wrap.content, getConversationKey(BROKER_SK, wrap.pubkey)));
    expect(seal).toMatchObject({ kind: 13, tags: [] });
  });

  it('asks the signer for the copy only when it is built', async () => {
    const { signer, nip44 } = client();
    let signed = 0;
    const counting: Signer = {
      ...signer,
      signEvent: (template) => {
        signed += 1;
        return signer.signEvent(template);
      },
    };
    const { buildCopy } = await wrapMessage(counting, nip44, BROKER, REQUEST, []);
    expect(signed).toBe(1);
    await buildCopy();
    expect(signed).toBe(2);
  });

  it('never takes its own copy for a broker reply', async () => {
    const { signer, nip44 } = client();
    const { buildCopy } = await wrapMessage(signer, nip44, BROKER, REQUEST, []);
    expect(await openWrap(nip44, await buildCopy(), signer.pubkey, BROKER)).toBeNull();
  });
});

describe('openWrap', () => {
  it('opens a broker reply addressed to this key and recomputes its id', async () => {
    const { signer, nip44 } = client();
    const wrap = brokerWrap(signer.pubkey, reply(signer.pubkey, { id: 'f'.repeat(64) }));
    const message = await openWrap(nip44, wrap, signer.pubkey, BROKER);
    expect(message).not.toBeNull();
    if (message === null) return;
    expect(message.content).toBe('the text');
    expect(message.tags).toEqual(reply(signer.pubkey).tags);
    const { id, ...unsigned } = message;
    expect(id).toBe(getEventHash(unsigned));
  });

  it('drops a wrap sealed by anyone but the broker', async () => {
    const { signer, nip44 } = client();
    const impostor = generateSecretKey();
    const wrap = brokerWrap(signer.pubkey, reply(signer.pubkey, { pubkey: getPublicKey(impostor) }), impostor);
    expect(await openWrap(nip44, wrap, signer.pubkey, BROKER)).toBeNull();
  });

  it('drops a message the seal signer did not write', async () => {
    const { signer, nip44 } = client();
    const wrap = brokerWrap(signer.pubkey, reply(signer.pubkey, { pubkey: getPublicKey(generateSecretKey()) }));
    expect(await openWrap(nip44, wrap, signer.pubkey, BROKER)).toBeNull();
  });

  it.each([
    ['not kind 14', { kind: 4 }],
    ['addressed to someone else', { tags: [['p', 'b'.repeat(64)]] }],
    ['a group', { tags: [['p', 'b'.repeat(64)], ['p', 'c'.repeat(64)]] }],
  ])('drops a message %s', async (_, overrides) => {
    const { signer, nip44 } = client();
    const inner = reply(signer.pubkey, overrides);
    expect(await openWrap(nip44, brokerWrap(signer.pubkey, inner), signer.pubkey, BROKER)).toBeNull();
  });

  it('drops a wrap for another key', async () => {
    const { signer } = client();
    const other = client();
    const wrap = brokerWrap(signer.pubkey, reply(signer.pubkey));
    expect(await openWrap(other.nip44, wrap, other.signer.pubkey, BROKER)).toBeNull();
  });
});
