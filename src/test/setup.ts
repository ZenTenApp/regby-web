/**
 * Runs before every test file. Testing Library unmounts what a test rendered
 * only through a global `afterEach`, which vitest does not expose by default,
 * so a screen left mounted would answer the next test's queries. Spies, stubbed
 * globals and env go back the same way, so none outlives the test that made it.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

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
