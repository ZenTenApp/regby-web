import { readFileSync } from 'node:fs';

import {
  REGBY_BROKER_SOURCES as PRODUCTION_SOURCES,
  REGBY_GUARDIAN as PRODUCTION_GUARDIAN,
  REGBY_STAGING_BROKER_SOURCES,
  REGBY_STAGING_GUARDIAN,
} from '@regby/sdk/relays';
import { NIP05_REGEX } from 'nostr-tools/nip05';
import { describe, expect, it, vi } from 'vitest';

/** The config module as a page built in `mode` would load it. */
async function loadIn(mode: string) {
  vi.stubEnv('MODE', mode);
  vi.resetModules();
  return import('./regby');
}

describe('config/regby', () => {
  it("asks production's sources, and reports to its Guardian, only in the production build", async () => {
    const config = await loadIn('production');
    expect(config.REGBY_BROKER_SOURCES).toEqual(PRODUCTION_SOURCES);
    expect(config.REGBY_BROKER_LABEL).toBe('regby@regby.org');
    expect(config.REGBY_GUARDIAN).toBe(PRODUCTION_GUARDIAN);
  });

  it.each(['staging', 'development', 'lan', 'test'])("asks staging's sources, and reports to its Guardian, in %s mode", async (mode) => {
    const config = await loadIn(mode);
    expect(config.REGBY_BROKER_SOURCES).toEqual(REGBY_STAGING_BROKER_SOURCES);
    expect(config.REGBY_BROKER_LABEL).toBe('regby-staging@regby.org');
    expect(config.REGBY_GUARDIAN).toBe(REGBY_STAGING_GUARDIAN);
  });
});

describe('index.html CSP', () => {
  // Both brokers' names, so a name on another domain cannot ship a page whose
  // lookup the CSP silently blocks.
  it.each([
    ['production', PRODUCTION_SOURCES],
    ['staging', REGBY_STAGING_BROKER_SOURCES],
  ])("lets %s's NIP-05 lookups through", (_broker, sources) => {
    const domains = sources.flatMap((source) =>
      source.kind === 'nip05' ? [NIP05_REGEX.exec(source.address)?.[2]] : [],
    );
    expect(domains.length).toBeGreaterThanOrEqual(2);
    const index = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const connectSrc = /connect-src ([^;"]*)/.exec(index)?.[1]?.split(' ');
    for (const domain of domains) expect(connectSrc).toContain(`https://${domain}`);
  });
});
