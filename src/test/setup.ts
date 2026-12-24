/**
 * Runs before every test file. Testing Library unmounts what a test rendered
 * only through a global `afterEach`, which vitest does not expose by default,
 * so a screen left mounted would answer the next test's queries. Spies, stubbed
 * globals and env go back the same way, so none outlives the test that made it.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

/** A relay out of reach: connecting fails at once, so the broker's profile
 *  source answers nothing and the NIP-05 names decide alone. */
class UnreachableRelaySocket {
  constructor() {
    throw new TypeError('no network in tests');
  }
}
// nostr-tools reads the global WebSocket once, when a test file imports it,
// which is before any `beforeEach`. So it is set here, at setup load, and set
// directly rather than stubbed, so `unstubAllGlobals` never puts a real one back.
Object.defineProperty(globalThis, 'WebSocket', { value: UnreachableRelaySocket, configurable: true, writable: true });

// No test reaches the network: the app's one fetch, the broker's NIP-05
// lookup, fails here unless a test stubs an answer (see `test/nip05.ts`).
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(() => Promise.reject(new TypeError('no network in tests'))));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
