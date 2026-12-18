/**
 * The worker's side of the protocol, driven through the same `self` the
 * browser would give it.
 */
import { getPublicKey } from 'nostr-tools/pure';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FIXTURE_PEM, FIXTURE_PEM_PASSPHRASE, FIXTURE_ZERO_CARD_PUBKEY } from '@/test/ssh-keys';

import type { KeyWorkerRequest, KeyWorkerResponse } from './protocol';

const scope = {
  onmessage: null as ((event: MessageEvent<KeyWorkerRequest>) => void) | null,
  postMessage: vi.fn<(response: KeyWorkerResponse, options: StructuredSerializeOptions) => void>(),
};

beforeEach(async () => {
  scope.postMessage.mockClear();
  vi.stubGlobal('self', scope);
  await import('./key-worker');
});

function send(request: KeyWorkerRequest): { response: KeyWorkerResponse; transfer: Transferable[] } {
  scope.onmessage?.(new MessageEvent('message', { data: request }));
  expect(scope.postMessage).toHaveBeenCalledTimes(1);
  const [response, options] = scope.postMessage.mock.calls[0] ?? [];
  if (response === undefined) throw new Error('no response');
  return { response, transfer: options?.transfer ?? [] };
}

const LOGIN = {
  pem: FIXTURE_PEM,
  passphrase: FIXTURE_PEM_PASSPHRASE,
  subaccount: '0000',
  cardLabel: '0000',
};

describe('key worker', () => {
  it('answers warmup with nothing to transfer', () => {
    expect(send({ id: 7, kind: 'warmup' })).toEqual({
      response: { id: 7, ok: true, kind: 'warmup', result: {} },
      transfer: [],
    });
  });

  it('answers an estimate in seconds', () => {
    const { response } = send({ id: 8, kind: 'estimate', rounds: 4 });
    expect(response).toMatchObject({ id: 8, ok: true, kind: 'estimate' });
    if (response.ok && response.kind === 'estimate') expect(response.result.seconds).toBeGreaterThan(0);
  });

  it('derives the zero card key and transfers its buffer rather than cloning it', () => {
    const { response, transfer } = send({ id: 9, kind: 'ssh-login', ...LOGIN });
    if (!response.ok || response.kind !== 'ssh-login') throw new Error('login failed');
    expect(response.id).toBe(9);
    expect(getPublicKey(response.result.secretKey)).toBe(FIXTURE_ZERO_CARD_PUBKEY);
    expect(transfer).toEqual([response.result.secretKey.buffer]);
  });

  it('answers a failure with its code, so it survives the clone', () => {
    expect(send({ id: 10, kind: 'ssh-login', ...LOGIN, passphrase: 'wrong' })).toEqual({
      response: { id: 10, ok: false, code: 'wrong-passphrase', message: 'Invalid checkints - wrong passphrase' },
      transfer: [],
    });
  });

  it('answers an unexpected throw as internal', () => {
    const { response } = send({ id: 11, kind: 'ssh-login', ...LOGIN, pem: null as unknown as string });
    expect(response).toMatchObject({ id: 11, ok: false, code: 'internal' });
  });
});
