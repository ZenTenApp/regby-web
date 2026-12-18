import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { delay } from '@/lib/delay';
import { ScriptedWorker, installScriptedWorker } from '@/test/key-worker';
import { keyError } from '@/test/ssh-keys';

import { keyWorker } from './client';

beforeEach(installScriptedWorker);
afterEach(() => keyWorker.terminate());

function onlyWorker(): ScriptedWorker {
  const [worker, ...more] = ScriptedWorker.created;
  if (worker === undefined || more.length > 0) throw new Error(`${ScriptedWorker.created.length} workers, not one`);
  return worker;
}

/** The id the client gave its `index`th message; ids run on across tests. */
function postedId(index = 0): number {
  const message = onlyWorker().posted[index];
  if (message === undefined) throw new Error(`no message ${index}`);
  return message.id;
}

/** A promise's outcome, without letting a rejection go unhandled. */
function settled<T>(promise: Promise<T>) {
  const outcome: { value?: T; error?: unknown; done: boolean } = { done: false };
  promise.then(
    (value) => Object.assign(outcome, { value, done: true }),
    (error: unknown) => Object.assign(outcome, { error, done: true }),
  );
  return outcome;
}

const LOGIN = { pem: 'p', passphrase: 'x', subaccount: '', cardLabel: '' };

describe('keyWorker', () => {
  it('starts the module worker lazily, once', () => {
    expect(ScriptedWorker.created).toHaveLength(0);
    // Left pending: the afterEach terminate fails them.
    void keyWorker.request('warmup', {}).catch(() => undefined);
    void keyWorker.request('warmup', {}).catch(() => undefined);
    const worker = onlyWorker();
    expect(worker.url.pathname).toMatch(/key-worker\.ts$/);
    expect(worker.options).toEqual({ type: 'module' });
  });

  it('numbers each request and resolves it with its own answer', async () => {
    const first = keyWorker.request('estimate', { rounds: 16 });
    const second = keyWorker.request('estimate', { rounds: 64 });
    const [a, b] = [postedId(0), postedId(1)];
    expect(b).toBe(a + 1);
    expect(onlyWorker().posted).toEqual([
      { id: a, kind: 'estimate', rounds: 16 },
      { id: b, kind: 'estimate', rounds: 64 },
    ]);
    onlyWorker().reply({ id: b, ok: true, kind: 'estimate', result: { seconds: 8 } });
    onlyWorker().reply({ id: a, ok: true, kind: 'estimate', result: { seconds: 2 } });
    expect(await first).toEqual({ seconds: 2 });
    expect(await second).toEqual({ seconds: 8 });
  });

  it('turns a failure reply into a KeyError with its code', async () => {
    const pending = keyWorker.request('ssh-login', LOGIN);
    onlyWorker().reply({ id: postedId(), ok: false, code: 'wrong-passphrase', message: 'checkints' });
    await expect(pending).rejects.toThrow(keyError('wrong-passphrase', 'checkints'));
  });

  it('refuses an answer of another kind than was asked', async () => {
    const pending = keyWorker.request('estimate', { rounds: 1 });
    onlyWorker().reply({ id: postedId(), ok: true, kind: 'warmup', result: {} });
    await expect(pending).rejects.toThrow(keyError('internal', 'Worker answered warmup for estimate'));
  });

  it('ignores an answer to no pending request', async () => {
    const pending = settled(keyWorker.request('warmup', {}));
    const id = postedId();
    onlyWorker().reply({ id: id + 100, ok: false, code: 'internal', message: 'stranger' });
    await delay(0);
    expect(pending.done).toBe(false);
    onlyWorker().reply({ id, ok: true, kind: 'warmup', result: {} });
    // A second answer to the same id finds nothing pending.
    onlyWorker().reply({ id, ok: false, code: 'internal', message: 'late' });
    await delay(0);
    expect(pending).toEqual({ value: {}, done: true });
  });

  it('fails a request the worker cannot be sent, and forgets it', async () => {
    void keyWorker.request('warmup', {}).catch(() => undefined);
    onlyWorker().failPost = new Error('could not be cloned');
    await expect(keyWorker.request('estimate', { rounds: 1 })).rejects.toThrow(keyError('internal', 'could not be cloned'));
  });

  it('rejects every pending request when the worker crashes', async () => {
    const a = keyWorker.request('warmup', {});
    const b = keyWorker.request('estimate', { rounds: 1 });
    onlyWorker().crash('out of memory');
    await expect(a).rejects.toThrow('out of memory');
    await expect(b).rejects.toThrow('out of memory');
  });

  it('names a crash that comes without a message', async () => {
    const pending = keyWorker.request('warmup', {});
    onlyWorker().crash('');
    await expect(pending).rejects.toThrow('Key worker crashed');
  });

  it('forgets requests a crash already failed', async () => {
    const pending = settled(keyWorker.request('warmup', {}));
    const id = postedId();
    onlyWorker().crash('gone');
    onlyWorker().reply({ id, ok: true, kind: 'warmup', result: {} });
    await delay(0);
    expect(pending.error).toBeInstanceOf(Error);
    expect(pending.value).toBeUndefined();
  });

  it('terminate cancels what is running and starts the next request on a fresh worker', async () => {
    const pending = keyWorker.request('ssh-login', LOGIN);
    const first = onlyWorker();
    keyWorker.terminate();
    expect(first.terminated).toBe(true);
    await expect(pending).rejects.toThrow(keyError('internal', 'Key worker was terminated'));

    void keyWorker.request('warmup', {}).catch(() => undefined);
    expect(ScriptedWorker.created).toHaveLength(2);
  });

  it('terminate without a worker does nothing', () => {
    expect(() => keyWorker.terminate()).not.toThrow();
    expect(ScriptedWorker.created).toHaveLength(0);
  });

  it('warmup asks for nothing and swallows its own failure', async () => {
    keyWorker.warmup();
    expect(onlyWorker().posted).toEqual([{ id: postedId(), kind: 'warmup' }]);
    onlyWorker().crash('boom');
    await delay(0);
  });
});
