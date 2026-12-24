/** NIP-05 domains for tests: fetch answers with a nostr.json, which
 *  `@regby/sdk/broker-key` reads through the global fetch. */
import { vi, type Mock } from 'vitest';

/** Each domain lists the `name@domain` entries of `listed` and nothing else,
 *  so two names can be made to agree or not. */
export function stubNip05Names(listed: Record<string, string>): Mock<typeof fetch> {
  const fetchMock = vi.fn<typeof fetch>((input) => {
    const url = new URL(String(input));
    const name = url.searchParams.get('name') ?? '_';
    const pubkey = listed[`${name}@${url.hostname}`];
    return Promise.resolve(Response.json({ names: pubkey === undefined ? {} : { [name]: pubkey } }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Every NIP-05 name in `addresses` lists `pubkey`. */
export function stubNip05(addresses: readonly string[], pubkey: string): Mock<typeof fetch> {
  return stubNip05Names(Object.fromEntries(addresses.map((address) => [address, pubkey])));
}
