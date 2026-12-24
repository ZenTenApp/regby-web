/**
 * Workers for tests, which run in Node or jsdom where `Worker` does not
 * exist. `installInProcessKeyWorker` runs the real `key-worker.ts` on this
 * thread behind a `Worker`-shaped object, with every message structured-cloned
 * (and transferred) as `postMessage` would, so the client, the worker and the
 * SSH login run end to end. `installScriptedWorker` hands each message to the
 * test to answer, for the client's own edge cases.
 */
import { vi } from 'vitest';

import type { KeyWorkerRequest, KeyWorkerResponse } from '@/services/worker/protocol';

type MessageHandler = ((event: MessageEvent) => void) | null;

/** What key-worker.ts sees as `self`. One object for every test: the module binds it once, at import. */
const scope: {
  onmessage: MessageHandler;
  postMessage: (data: unknown, options?: StructuredSerializeOptions) => void;
} = { onmessage: null, postMessage: () => undefined };

/** Lets a queued message run, as a worker's would, after the caller's turn. */
const later = (run: () => void) => setTimeout(run, 0);

/** The `Worker` surface the key-worker client uses, shared by both fakes. */
abstract class FakeWorker {
  onmessage: MessageHandler = null;
  /** Only `message` is filled in: all a worker's load or crash error tells the client. */
  onerror: ((event: Pick<ErrorEvent, 'message'>) => void) | null = null;
  terminated = false;
  readonly url: URL;
  readonly options: WorkerOptions;

  constructor(url: URL, options: WorkerOptions) {
    this.url = url;
    this.options = options;
  }

  abstract postMessage(request: KeyWorkerRequest): void;

  terminate(): void {
    this.terminated = true;
  }
}

export class InProcessWorker extends FakeWorker {
  static created: InProcessWorker[] = [];
  /** The requests the page sent, as the worker received them. */
  readonly received: KeyWorkerRequest[] = [];

  constructor(url: URL, options: WorkerOptions) {
    super(url, options);
    InProcessWorker.created.push(this);
  }

  postMessage(request: KeyWorkerRequest): void {
    if (this.terminated) return;
    const cloned = structuredClone(request);
    later(() => {
      if (this.terminated) return;
      this.received.push(cloned);
      scope.postMessage = (response, options) => {
        const data = structuredClone(response, options);
        later(() => {
          if (!this.terminated) this.onmessage?.(new MessageEvent('message', { data }));
        });
      };
      scope.onmessage?.(new MessageEvent('message', { data: cloned }));
    });
  }
}

/** Stubs `Worker` with {@link InProcessWorker}; the setup file's `unstubAllGlobals` removes it. */
export async function installInProcessKeyWorker(): Promise<void> {
  InProcessWorker.created = [];
  vi.stubGlobal('Worker', InProcessWorker);
  // The module reads `self` once, at import, and binds `scope.onmessage`;
  // cached after. `self` goes straight back: in jsdom it is the window.
  const original = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { value: scope, configurable: true, writable: true });
  try {
    await import('@/services/worker/key-worker');
  } finally {
    if (original) Object.defineProperty(globalThis, 'self', original);
    else Reflect.deleteProperty(globalThis, 'self');
  }
}

export class ScriptedWorker extends FakeWorker {
  static created: ScriptedWorker[] = [];
  /** Makes `postMessage` throw, as cloning a value the worker cannot take does. */
  failPost: Error | null = null;
  readonly posted: KeyWorkerRequest[] = [];

  constructor(url: URL, options: WorkerOptions) {
    super(url, options);
    ScriptedWorker.created.push(this);
  }

  postMessage(request: KeyWorkerRequest): void {
    if (this.failPost) throw this.failPost;
    this.posted.push(request);
  }

  reply(response: KeyWorkerResponse): void {
    this.onmessage?.(new MessageEvent('message', { data: response }));
  }

  crash(message: string): void {
    this.onerror?.({ message });
  }
}

export function installScriptedWorker(): void {
  ScriptedWorker.created = [];
  vi.stubGlobal('Worker', ScriptedWorker);
}
