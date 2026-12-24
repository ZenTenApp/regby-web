/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeExtension, installExtension } from '@/test/nip07';

import { ExtensionError, detectExtension, extensionSigner } from './signer';

function setReadyState(state: DocumentReadyState): void {
  Object.defineProperty(document, 'readyState', { value: state, configurable: true });
}

afterEach(() => {
  // Back to jsdom's own getter.
  Reflect.deleteProperty(document, 'readyState');
});

/** Starts `detectExtension` under fake timers; the getter reads its answer, null while it waits. */
function startDetect(): () => boolean | null {
  vi.useFakeTimers();
  let result: boolean | null = null;
  void detectExtension().then((found) => {
    result = found;
  });
  return () => result;
}

/** Advances `detectExtension` up to `steps` steps of `stepMs`, an extension injecting at `inject.atStep`. */
async function detectAfter(stepMs: number, steps: number, inject?: { atStep: number }) {
  const result = startDetect();
  for (let step = 1; step <= steps && result() === null; step += 1) {
    if (inject?.atStep === step) installExtension(fakeExtension().provider);
    await vi.advanceTimersByTimeAsync(stepMs);
  }
  return result();
}

describe('detectExtension', () => {
  it('finds an extension that injected before the app ran, without waiting for load', async () => {
    setReadyState('loading');
    installExtension(fakeExtension().provider);
    expect(await detectAfter(0, 1)).toBe(true);
  });

  it('finds an extension that injects during the grace period', async () => {
    setReadyState('complete');
    expect(await detectAfter(50, 10, { atStep: 5 })).toBe(true);
  });

  it('gives up once the grace period after load has passed', async () => {
    setReadyState('complete');
    const result = startDetect();
    await vi.advanceTimersByTimeAsync(250);
    expect(result()).toBeNull();
    // The grace period is 300 ms; no poll past it.
    await vi.advanceTimersByTimeAsync(50);
    expect(result()).toBe(false);
  });

  it('starts the grace period only once the page has loaded', async () => {
    setReadyState('loading');
    const result = startDetect();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(result()).toBeNull();
    // An extension injecting just before load still counts.
    installExtension(fakeExtension().provider);
    window.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(0);
    expect(result()).toBe(true);
  });

  it('does not wait forever on a page load that stalls', async () => {
    setReadyState('loading');
    const result = startDetect();
    await vi.advanceTimersByTimeAsync(1_900);
    expect(result()).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(result()).toBe(false);
  });
});

describe('extensionSigner', () => {
  it("connects the extension's key", async () => {
    const extension = fakeExtension();
    installExtension(extension.provider);
    const signer = await extensionSigner();
    expect(signer.pubkey).toBe(extension.signer.pubkey);
    expect(signer.nip04).not.toBeNull();
    expect(signer.nip44).not.toBeNull();
  });

  it('words a missing extension', async () => {
    await expect(extensionSigner()).rejects.toEqual(
      new ExtensionError('No Nostr signer extension found in this browser.'),
    );
  });

  it('words an extension with neither cipher, without prompting', async () => {
    const extension = fakeExtension({ without: 'both' });
    installExtension(extension.provider);
    await expect(extensionSigner()).rejects.toEqual(
      new ExtensionError('Your signer extension supports neither NIP-44 nor NIP-04 encryption.'),
    );
    expect(extension.getPublicKey).not.toHaveBeenCalled();
  });

  it.each(['nip04', 'nip44'] as const)('accepts an extension without %s', async (without) => {
    installExtension(fakeExtension({ without }).provider);
    const signer = await extensionSigner();
    expect(signer[without]).toBeNull();
  });

  it.each([
    ['both ciphers', {}],
    ['one cipher', { without: 'nip04' }],
  ] as const)('words a malformed public key from an extension with %s', async (_case, options) => {
    installExtension(fakeExtension({ ...options, getPublicKey: () => Promise.resolve('npub1notHex') }).provider);
    await expect(extensionSigner()).rejects.toEqual(
      new ExtensionError('Your signer extension gave a malformed public key.'),
    );
  });

  it("passes the extension's own refusal through unworded", async () => {
    const declined = new Error('User rejected');
    installExtension(fakeExtension({ getPublicKey: () => Promise.reject(declined) }).provider);
    await expect(extensionSigner()).rejects.toBe(declined);
  });

  it('names itself for the login notice', () => {
    expect(new ExtensionError('x').name).toBe('ExtensionError');
  });
});
