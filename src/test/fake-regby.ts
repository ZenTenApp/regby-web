/**
 * The ReGBY network for app tests: the SDK's memory relays, named and shaped
 * like this deployment's (taking gift wraps as `nip17` says), and its fake broker,
 * which follows the spec's state machine. A test mocks `createRegbyClient`
 * to {@link FakeRegby.connect}, so every client the app creates keeps the
 * options the app gave it, broker key included, and runs over this network
 * instead of sockets. `createGuardianReporter` is mocked to
 * {@link FakeRegby.connectReporter} the same way, with a Guardian whose key
 * the test holds, so it can read what the app reported. The test lists the
 * fake broker's key under the broker's NIP-05 names (`stubNip05`), so the app
 * reaches it only by looking it up.
 */
import { CODE_LENGTH, openWrap, type ChatMessage } from '@regby/sdk';
import type { createRegbyClient, RegbyClient, RegbyClientOptions } from '@regby/sdk/client';
import {
  DEFAULT_REPORT_EXPIRY_SECONDS,
  type createGuardianReporter,
  type GuardianReporter,
  type GuardianReporterOptions,
} from '@regby/sdk/guardian';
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
  /** Stands in for `createGuardianReporter`: the app's options, on this network, to a Guardian that can be read. */
  connectReporter(options: GuardianReporterOptions): GuardianReporter;
  /** The stand-in Guardian's pubkey: a wrap to it is a report. */
  testGuardianPubkey: string;
  /** What the app reported, oldest first. */
  reports(): Promise<ChatMessage[]>;
  /** Another party, outside the page, over NIP-17: the merchant a customer redeems from, or a customer. */
  peer(): RegbyClient;
  /** Codes the broker issues next, in order; random after. */
  queueCodes(...codes: string[]): void;
  dispose(): void;
}

/** The SDK's own factories, unmocked. */
export interface RealSdk {
  createRegbyClient: typeof createRegbyClient;
  createGuardianReporter: typeof createGuardianReporter;
}

export async function startFakeRegby(real: RealSdk): Promise<FakeRegby> {
  const network = createMemoryNetwork({
    relays: REGBY_RELAYS.map((relay) => ({
      url: relay.url,
      acceptsGiftWraps: relay.nip17,
      maxExpirySeconds: DEFAULT_REPORT_EXPIRY_SECONDS,
    })),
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
  // Stands in for the real Guardian, whose key no test may hold: reports are encrypted to it.
  const testGuardian = generateLocalSigner();
  const reporters: GuardianReporter[] = [];

  const pool = (): MemoryPool => {
    const created = network.pool();
    pools.push(created);
    return created;
  };

  const connect = (options: RegbyClientOptions): RegbyClient => {
    const client = real.createRegbyClient({ ...options, pool: pool() });
    const record: AppClient = { options, client, closed: false };
    const close = client.close.bind(client);
    client.close = () => {
      record.closed = true;
      close();
    };
    appClients.push(record);
    return client;
  };

  const connectReporter = (options: GuardianReporterOptions): GuardianReporter => {
    const reporter = real.createGuardianReporter({
      ...options,
      guardian: testGuardian.pubkey,
      createPool: () => network.pool(),
    });
    reporters.push(reporter);
    return reporter;
  };

  const reports = async (): Promise<ChatMessage[]> => {
    const events = relaysFor('nip17').flatMap((url) => [...network.relay(url).events()]);
    const opened = await Promise.all(
      events.map((wrap) => openWrap(testGuardian.nip44, wrap, { recipient: testGuardian.pubkey, sender: null })),
    );
    // Each report is on every relay.
    return [...new Map(opened.flatMap((message) => (message === null ? [] : [[message.id, message]]))).values()];
  };

  const peer = (): RegbyClient => {
    const client = real.createRegbyClient({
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
    connectReporter,
    testGuardianPubkey: testGuardian.pubkey,
    reports,
    peer,
    queueCodes: (...codes) => queued.push(...codes),
    dispose: () => {
      for (const reporter of reporters) reporter.close();
      for (const client of peers) client.close();
      for (const { client } of appClients) client.close();
      broker.stop();
      for (const created of pools) created.destroy();
    },
  };
}
