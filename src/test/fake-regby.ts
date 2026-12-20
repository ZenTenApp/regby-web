/**
 * The ReGBY network for app tests: the SDK's memory relays, named and shaped
 * like this deployment's (dm3 refusing gift wraps), and its fake broker,
 * which follows the spec's state machine. A test mocks `createRegbyClient`
 * to {@link FakeRegby.connect}, so every client the app creates keeps the
 * options the app gave it, broker key included, and runs over this network
 * instead of sockets. The test lists the fake broker's key under the broker's
 * NIP-05 names (`stubNip05`), so the app reaches it only by looking it up.
 */
import { CODE_LENGTH } from '@regby/sdk';
import type { createRegbyClient, RegbyClient, RegbyClientOptions } from '@regby/sdk/client';
import { generateLocalSigner } from '@regby/sdk/signers';
import { createFakeBroker, createMemoryNetwork, type FakeBroker, type MemoryNetwork, type MemoryPool } from '@regby/sdk/testing';

import { REGBY_CLOCK_SKEW_SECONDS, REGBY_RELAYS } from '@/config/regby';
import { relaysFor } from '@/services/regby/client';

/** A client the app created, with the options it chose. */
export interface AppClient {
  options: RegbyClientOptions;
  client: RegbyClient;
  closed: boolean;
}

export interface FakeRegby {
  network: MemoryNetwork;
  broker: FakeBroker;
  /** Every client the app created, oldest first. */
  appClients: AppClient[];
  /** Stands in for `createRegbyClient`: the app's options, on this network. */
  connect(options: RegbyClientOptions): RegbyClient;
  /** Another party, outside the page, over NIP-17: the merchant a customer redeems from, or a customer. */
  peer(): RegbyClient;
  /** Codes the broker issues next, in order; random after. */
  queueCodes(...codes: string[]): void;
  dispose(): void;
}

export async function startFakeRegby(createReal: typeof createRegbyClient): Promise<FakeRegby> {
  const network = createMemoryNetwork({
    relays: REGBY_RELAYS.map((relay) => ({ url: relay.url, acceptsGiftWraps: relay.nip17 })),
  });
  const queued: string[] = [];
  const broker = createFakeBroker({
    network,
    clockSkewSeconds: REGBY_CLOCK_SKEW_SECONDS,
    nextCode: () => queued.shift() ?? String(Math.floor(Math.random() * 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0'),
  });
  await broker.start();

  const pools: MemoryPool[] = [];
  const peers: RegbyClient[] = [];
  const appClients: AppClient[] = [];

  const pool = (): MemoryPool => {
    const created = network.pool();
    pools.push(created);
    return created;
  };

  const connect = (options: RegbyClientOptions): RegbyClient => {
    const client = createReal({ ...options, pool: pool() });
    const record: AppClient = { options, client, closed: false };
    const close = client.close.bind(client);
    client.close = () => {
      record.closed = true;
      close();
    };
    appClients.push(record);
    return client;
  };

  const peer = (): RegbyClient => {
    const client = createReal({
      signer: generateLocalSigner(),
      envelope: 'nip17',
      broker: { pubkey: broker.pubkey, clockSkewSeconds: REGBY_CLOCK_SKEW_SECONDS },
      relays: relaysFor('nip17'),
      clientName: 'regby-test-peer',
      pool: pool(),
    });
    peers.push(client);
    return client;
  };

  return {
    network,
    broker,
    appClients,
    connect,
    peer,
    queueCodes: (...codes) => queued.push(...codes),
    dispose: () => {
      for (const client of peers) client.close();
      for (const { client } of appClients) client.close();
      broker.stop();
      for (const created of pools) created.destroy();
    },
  };
}
