/**
 * Runs before every test file. Testing Library unmounts what a test rendered
 * only through a global `afterEach`, which vitest does not expose by default,
 * so a screen left mounted would answer the next test's queries. Spies, stubbed
 * globals and env go back the same way, so none outlives the test that made it.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
