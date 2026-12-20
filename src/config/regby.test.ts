import { readFileSync } from 'node:fs';

import { NIP05_REGEX } from 'nostr-tools/nip05';
import { describe, expect, it, vi } from 'vitest';

/** The config module as a fresh page load with `list` in the env would see it. */
async function loadWith(list: string | undefined) {
  vi.stubEnv('VITE_REGBY_BROKER_NIP05', list);
  vi.resetModules();
  return import('./regby');
}

const readRepoFile = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('config/regby', () => {
  it('takes its sources from the env, the first name shown', async () => {
    const config = await loadWith('regby-staging@regby.org,regby-staging@nostr.box');
    expect(config.REGBY_BROKER_SOURCES.map((source) => source.label)).toEqual([
      'regby-staging@regby.org',
      'regby-staging@nostr.box',
    ]);
    expect(config.REGBY_BROKER_LABEL).toBe('regby-staging@regby.org');
  });

  it.each([
    ['not set', undefined],
    ['a hex key', 'ab'.repeat(32)],
  ])('fails at load when the list is %s', async (_case, list) => {
    await expect(loadWith(list)).rejects.toThrow('VITE_REGBY_BROKER_NIP05 must list NIP-05 names');
  });

  it('fails at load with one name outside production', async () => {
    await expect(loadWith('regby@regby.org')).rejects.toThrow('2 must agree');
  });
});

describe('index.html CSP', () => {
  // Every committed build's names, so a name on another domain cannot ship a
  // page whose lookup the CSP silently blocks.
  it.each(['.env.production', '.env.staging', '.env.example'])("lets %s's broker lookups through", (file) => {
    const list = /^VITE_REGBY_BROKER_NIP05=(.+)$/m.exec(readRepoFile(file))?.[1] ?? '';
    const domains = list.split(',').map((name) => NIP05_REGEX.exec(name.trim())?.[2]);
    expect(domains.length).toBeGreaterThanOrEqual(2);
    const connectSrc = /connect-src ([^;"]*)/.exec(readRepoFile('index.html'))?.[1]?.split(' ');
    for (const domain of domains) expect(connectSrc).toContain(`https://${domain}`);
  });
});
