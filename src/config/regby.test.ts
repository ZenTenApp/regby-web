import { describe, expect, it, vi } from 'vitest';

/** The config module as a fresh page load with `key` in the env would see it. */
async function loadWith(key: string | undefined) {
  vi.stubEnv('VITE_REGBY_MIDDLEMAN_PUBKEY', key);
  vi.resetModules();
  return import('./regby');
}

describe('config/regby', () => {
  it('takes a 64-char lowercase hex broker key', async () => {
    const key = 'ab'.repeat(32);
    expect((await loadWith(key)).REGBY_BROKER_PUBKEY).toBe(key);
  });

  it.each([
    ['not set', undefined],
    ['empty', ''],
    ['uppercase', 'AB'.repeat(32)],
    ['an npub', 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6'],
    ['one char short', 'a'.repeat(63)],
  ])('fails at load when the key is %s', async (_case, key) => {
    await expect(loadWith(key)).rejects.toThrow('VITE_REGBY_MIDDLEMAN_PUBKEY must be 64 lowercase hex chars');
  });
});
