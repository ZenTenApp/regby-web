/**
 * @vitest-environment jsdom
 *
 * The whole app over the SDK's memory relays and fake broker: login, both
 * roles, both envelopes, and the parties on the other side of each code. The
 * app builds its clients itself; only the transport is swapped, and both of
 * the broker's NIP-05 names list the fake broker (see `test/fake-regby.ts`).
 */
import { MAX_EXPIRY_SECONDS, GIFT_WRAP_KIND, NIP04_KIND, hasTag, tagValue } from '@regby/sdk';
import type { RegbyClient, RegbyClientOptions } from '@regby/sdk/client';
import { DEFAULT_REPORT_EXPIRY_SECONDS, type GuardianReporter, type GuardianReporterOptions } from '@regby/sdk/guardian';
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REGBY_BROKER_SOURCES, REGBY_RELAYS } from '@/config/regby';
import { delay } from '@/lib/delay';
import { npub, shortNpub } from '@/lib/npub';
import { REGBY_ERROR_TEXT } from '@/services/regby/errors';
import { codeBox, codeBoxValues, query } from '@/test/dom';
import { stubNip05, stubNip05Names } from '@/test/nip05';
import { startFakeRegby, type FakeRegby } from '@/test/fake-regby';
import { fakeExtension, installExtension } from '@/test/nip07';

import { App } from './App';

const config = vi.hoisted(() => ({ reportRoleErrors: false }));

vi.mock('@/config/regby', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/regby')>()),
  get REPORT_ROLE_ERRORS() {
    return config.reportRoleErrors;
  },
}));

const sdk = vi.hoisted(() => ({
  connect: null as ((options: RegbyClientOptions) => RegbyClient) | null,
  connectReporter: null as ((options: GuardianReporterOptions) => GuardianReporter) | null,
}));

vi.mock('@regby/sdk/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@regby/sdk/client')>()),
  createRegbyClient: (options: RegbyClientOptions) => {
    if (sdk.connect === null) throw new Error('no fake ReGBY network');
    return sdk.connect(options);
  },
}));

vi.mock('@regby/sdk/guardian', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@regby/sdk/guardian')>()),
  createGuardianReporter: (options: GuardianReporterOptions) => {
    if (sdk.connectReporter === null) throw new Error('no fake ReGBY network');
    return sdk.connectReporter(options);
  },
}));

// Signing, NIP-44 and gift wrapping each round trip; the default 1 s is tight.
configure({ asyncUtilTimeout: 4_000 });

let regby: FakeRegby;

// A test build asks staging's sources. The guardian's relays are out of
// reach in tests (test/setup.ts), so both names must agree, and the guardian
// shows as a source that did not answer.
const BROKER_NAMES = REGBY_BROKER_SOURCES.flatMap((source) => (source.kind === 'nip05' ? [source.address] : []));
const GUARDIAN = REGBY_BROKER_SOURCES.find((source) => source.kind === 'profile')?.label ?? '';
const [FIRST_NAME = '', SECOND_NAME = ''] = BROKER_NAMES;

beforeEach(async () => {
  const { createRegbyClient } = await vi.importActual<typeof import('@regby/sdk/client')>('@regby/sdk/client');
  const { createGuardianReporter } =
    await vi.importActual<typeof import('@regby/sdk/guardian')>('@regby/sdk/guardian');
  regby = await startFakeRegby({ createRegbyClient, createGuardianReporter });
  sdk.connect = regby.connect;
  sdk.connectReporter = regby.connectReporter;
  stubNip05(BROKER_NAMES, regby.broker.pubkey);
});

afterEach(() => {
  cleanup();
  regby.dispose();
  sdk.connect = null;
  sdk.connectReporter = null;
  config.reportRoleErrors = false;
});

function renderApp(): UserEvent {
  const user = userEvent.setup();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  return user;
}

/** Picks a role once login has settled on an identity. */
async function pickRole(user: UserEvent, role: 'Merchant' | 'Customer'): Promise<void> {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: `${role} Role` });
  await waitFor(() => expect(button.disabled).toBe(false));
  await user.click(button);
}

const back = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Back' }));
const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Content to share' });
const codeOnScreen = (code: string) => screen.findByRole('img', { name: `ReGBY code ${code}` });

/** Merchant: compose `text` and wait for `code` on the code screen. */
async function generate(user: UserEvent, text: string, code: string): Promise<void> {
  if (text !== '') await user.type(field(), text);
  await user.click(screen.getByRole('button', { name: 'Generate Code' }));
  await codeOnScreen(code);
}

/** Picks an envelope on the login screen, once it shows. */
async function pickEnvelope(user: UserEvent, name: 'NIP-04' | 'NIP-17'): Promise<void> {
  await screen.findByRole('button', { name: 'Merchant Role' });
  await user.click(screen.getByRole('radio', { name }));
}

/** Customer: type a code into the boxes. */
async function typeCode(user: UserEvent, code: string): Promise<void> {
  await user.click(codeBox(1));
  await user.keyboard(code);
}

/**
 * Waits into the next whole second. A NIP-17 request repeated within the
 * same second, same text, has the same message id, so the broker drops it as
 * a duplicate and the client takes the earlier reply: the old code. An SDK
 * issue; until it is fixed there, a regenerate here waits it out.
 */
const nextSecond = () => delay(1_050 - (Date.now() % 1_000));

const lastAppClient = () => {
  const client = regby.appClients.at(-1);
  if (client === undefined) throw new Error('the app created no client');
  return client;
};

describe('App: merchant', () => {
  it('mints a code for the text and shows it with its QR and countdown', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'Wi-Fi: hunter2', '12345678');
    expect(screen.getByText(/^Expires in [01]:\d\d$/)).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'QR code of the shared text' })).toBeTruthy();
    expect(regby.broker.codes()).toEqual([
      expect.objectContaining({ code: '12345678', content: 'Wi-Fi: hunter2', merchant: lastAppClient().client.pubkey }),
    ]);
  });

  it('shows who redeemed the code', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    const customer = regby.peer();
    const redeemed = await customer.redeem('12345678');
    expect(redeemed.content).toBe('hello');
    expect((await screen.findByText(/^Redeemed by/)).textContent).toBe(`Redeemed by ${shortNpub(customer.pubkey)}`);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('voids the code when a second customer types it, then mints a new one', async () => {
    regby.queueCodes('12345678', '87654321');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    await regby.peer().redeem('12345678');
    await expect(regby.peer().redeem('12345678')).rejects.toMatchObject({ reason: 'regby_code_already_redeemed' });
    expect((await screen.findByRole('alert')).textContent).toBe('Warning Please confirm with customer.');
    expect(screen.getByRole('img', { name: 'No ReGBY code' })).toBeTruthy();

    await nextSecond();
    await user.click(screen.getByRole('button', { name: 'Generate' }));
    await codeOnScreen('87654321');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(regby.broker.codes().map((code) => code.content)).toEqual(['hello', 'hello']);
  });

  it('replaces a live code, and stops listening to the old one', async () => {
    regby.queueCodes('11111111', '22222222');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '11111111');
    await nextSecond();
    await user.click(screen.getByRole('button', { name: 'Generate a new code' }));
    await codeOnScreen('22222222');
    await regby.peer().redeem('11111111');
    // Give the broker's notice for the old code time to arrive, and be ignored.
    await delay(200);
    expect(screen.queryByText(/^Redeemed by/)).toBeNull();
    expect(screen.getByText(/^Expires in/)).toBeTruthy();
  });

  it('says when the broker is busy, and drops that once the text changes', async () => {
    regby.broker.setBusy(true);
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await user.type(field(), 'hello');
    await user.click(screen.getByRole('button', { name: 'Generate Code' }));
    expect(await screen.findByText(REGBY_ERROR_TEXT.regby_code_busy)).toBeTruthy();
    expect(field().value).toBe('hello');
    await user.type(field(), '!');
    expect(screen.queryByText(REGBY_ERROR_TEXT.regby_code_busy)).toBeNull();
  });

  it('holds the compose screen while a code is on its way', async () => {
    regby.broker.stop();
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await user.type(field(), 'hello');
    await user.click(screen.getByRole('button', { name: 'Generate Code' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Generating…' }).disabled).toBe(true);
    expect(field().disabled).toBe(true);
  });

  it('leaves a failed new code behind on the way Back', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    regby.broker.setBusy(true);
    await nextSecond();
    await user.click(screen.getByRole('button', { name: 'Generate a new code' }));
    expect(await screen.findByText(REGBY_ERROR_TEXT.regby_code_busy)).toBeTruthy();
    await back(user);
    expect(field().value).toBe('hello');
    expect(screen.queryByText(REGBY_ERROR_TEXT.regby_code_busy)).toBeNull();
  });

  it('keeps the draft from the code back to compose, and drops it with the role', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'draft text', '12345678');
    await back(user);
    expect(field().value).toBe('draft text');
    await back(user);
    await pickRole(user, 'Merchant');
    expect(field().value).toBe('');
  });

  it('keeps the QR preference across role visits', async () => {
    regby.queueCodes('11111111', '22222222');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await user.click(screen.getByRole('switch', { name: 'QR' }));
    await generate(user, 'hello', '11111111');
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
    await back(user);
    await back(user);
    await pickRole(user, 'Merchant');
    expect(screen.getByRole<HTMLInputElement>('switch', { name: 'QR' }).checked).toBe(false);
  });

  it('mints a pairing-only code for empty text', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, '', '12345678');
    expect(screen.getByRole('img', { name: 'No text shared' })).toBeTruthy();
    const redeemed = await regby.peer().redeem('12345678');
    expect(redeemed.content).toBe('');
    expect(await screen.findByText(/^Redeemed by/)).toBeTruthy();
  });
});

describe('App: customer', () => {
  it('redeems a typed code and shows the text from its merchant', async () => {
    regby.queueCodes('24681357');
    const merchant = regby.peer();
    await merchant.request('Door code: 4321\nSee you!');
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '24681357');
    const body = await screen.findByText(/^Door code/);
    expect(body.textContent).toBe('Door code: 4321\nSee you!');
    expect(document.querySelector('.content-panel-from')?.textContent).toBe(`From: ${shortNpub(merchant.pubkey)}`);
    expect(screen.getByRole('img', { name: 'ReGBY code 24681357' })).toBeTruthy();
  });

  it('starts over from Clear, then leaves the role from Back', async () => {
    regby.queueCodes('24681357');
    await regby.peer().request('hi');
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '24681357');
    await user.click(await screen.findByRole('button', { name: 'Clear' }));
    expect(codeBoxValues()).toEqual(['', '', '', '']);
    await back(user);
    expect(await screen.findByRole('button', { name: 'Customer Role' })).toBeTruthy();
  });

  it('draws an unknown code as not found and clears the boxes', async () => {
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '99999999');
    expect((await screen.findByRole('alert')).textContent).toBe('Code not found. Request and enter new code.');
    expect(codeBoxValues()).toEqual(['', '', '', '']);
    // Back from a failure clears it; Back again leaves the role.
    await back(user);
    expect(screen.queryByRole('alert')).toBeNull();
    await back(user);
    expect(await screen.findByRole('button', { name: 'Merchant Role' })).toBeTruthy();
  });

  it('draws a code someone else redeemed as an error', async () => {
    regby.queueCodes('13572468');
    await regby.peer().request('hi');
    await regby.peer().redeem('13572468');
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '13572468');
    expect((await screen.findByRole('alert')).textContent).toBe('Error encountered. Request and enter new code.');
  });

  it('shows progress while the broker has not answered', async () => {
    regby.broker.stop();
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '12345678');
    expect(screen.getByRole('status').textContent).toBe('Redeeming…');
    expect(codeBox(1).disabled).toBe(true);
  });

  it('dismisses a failure as soon as the next code is typed', async () => {
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '99999999');
    await screen.findByRole('alert');
    await typeCode(user, '1');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a pairing-only code as such', async () => {
    regby.queueCodes('11223344');
    await regby.peer().request('');
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '11223344');
    expect(await screen.findByText('No content provided. Intended only for pairing npubs.')).toBeTruthy();
  });

  it("renders the merchant's markup as text", async () => {
    regby.queueCodes('55667788');
    await regby.peer().request('<img src=x onerror=alert(1)>');
    const user = renderApp();
    await pickRole(user, 'Customer');
    await typeCode(user, '55667788');
    const body = await screen.findByText('<img src=x onerror=alert(1)>');
    expect(body.querySelector('img')).toBeNull();
  });
});

describe('App: envelopes and relays', () => {
  it('sends NIP-17 by default, to every relay marked nip17', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    const { options } = lastAppClient();
    expect(options.envelope).toBe('nip17');
    expect(options.relays).toEqual(['wss://dm1.zentext.me', 'wss://dm2.nostr.box', 'wss://dm3.npub.cx']);
    expect(regby.broker.codes()[0]?.envelope).toBe('nip17');
    expect(regby.network.relay('wss://dm3.npub.cx').events().some((event) => event.kind === GIFT_WRAP_KIND)).toBe(true);
  });

  it('sends NIP-04 to every relay when picked', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickEnvelope(user, 'NIP-04');
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    const { options, client } = lastAppClient();
    expect(options.envelope).toBe('nip04');
    expect(options.relays).toHaveLength(3);
    expect(regby.broker.codes()[0]?.envelope).toBe('nip04');
    const dm3 = regby.network.relay('wss://dm3.npub.cx').events();
    expect(dm3.some((event) => event.kind === NIP04_KIND && event.pubkey === client.pubkey)).toBe(true);
  });

  it('tags every event with the client name, and an expiration within 72 h, or 10 days for a report', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickEnvelope(user, 'NIP-04');
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    await back(user);
    await back(user);
    await pickEnvelope(user, 'NIP-17');
    await pickRole(user, 'Customer');
    await typeCode(user, '12345678');
    await screen.findByText('hello');

    // The broker and the test's peers name themselves; everything else is the app's.
    const events = REGBY_RELAYS.flatMap((relay) => regby.network.relay(relay.url).events());
    const names = new Set(events.map((event) => tagValue(event.tags, 'client')));
    expect([...names].sort()).toEqual(['regby-middleware', 'regby-web']);
    const mine = events.filter((event) => tagValue(event.tags, 'client') === 'regby-web');
    // The merchant's kind 4 request; the customer's gift wrap and its sender copy; the report of a silent source.
    expect(new Set(mine.map((event) => event.kind))).toEqual(new Set([NIP04_KIND, GIFT_WRAP_KIND]));
    const now = Math.floor(Date.now() / 1000);
    for (const event of mine) {
      const expiration = Number(tagValue(event.tags, 'expiration'));
      expect(expiration).toBeGreaterThan(now);
      const isReport = hasTag(event.tags, 'p', regby.testGuardianPubkey);
      expect(expiration).toBeLessThanOrEqual(now + (isReport ? DEFAULT_REPORT_EXPIRY_SECONDS : MAX_EXPIRY_SECONDS));
    }
  });
});

describe('App: identity', () => {
  it('keeps one identity across role visits, with a client per visit closed on leaving', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await back(user);
    await pickRole(user, 'Customer');
    expect(regby.appClients).toHaveLength(2);
    const [first, second] = regby.appClients;
    expect(first?.closed).toBe(true);
    expect(second?.closed).toBe(false);
    expect(second?.options.signer).toBe(first?.options.signer);
  });

  it("signs with the extension's key, asking it once per page load", async () => {
    regby.queueCodes('12345678');
    const extension = fakeExtension();
    installExtension(extension.provider);
    const user = renderApp();
    expect(await screen.findByText(`Signed in as ${shortNpub(extension.signer.pubkey)}`)).toBeTruthy();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    expect(regby.broker.codes()[0]?.merchant).toBe(extension.signer.pubkey);
    await back(user);
    await back(user);
    await pickRole(user, 'Customer');
    expect(extension.getPublicKey).toHaveBeenCalledTimes(1);
  });

  it('falls back to NIP-04 for an extension without NIP-44', async () => {
    regby.queueCodes('12345678');
    installExtension(fakeExtension({ without: 'nip44' }).provider);
    const user = renderApp();
    await screen.findByText(/^Signed in as/);
    const envelopes = within(screen.getByRole('radiogroup', { name: 'Encryption' }));
    expect(envelopes.getByRole<HTMLButtonElement>('radio', { name: 'NIP-17' }).disabled).toBe(true);
    expect(envelopes.getByRole('radio', { name: 'NIP-04' }).getAttribute('aria-checked')).toBe('true');
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    expect(regby.broker.codes()[0]?.envelope).toBe('nip04');
  });

  it('uses a demo key, and says so, when the extension declines', async () => {
    installExtension(fakeExtension({ getPublicKey: () => Promise.reject(new Error('no')) }).provider);
    const user = renderApp();
    expect(await screen.findByText('Your signer did not log in, so this is a demo key.')).toBeTruthy();
    expect(screen.getByText('Select DEMO mode')).toBeTruthy();
    await pickRole(user, 'Customer');
    expect(lastAppClient().options.signer.pubkey).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('App: broker', () => {
  const brokerStatus = () => document.querySelector('.broker-id')?.getAttribute('data-status');
  const rolesLocked = () =>
    ['Merchant Role', 'Customer Role'].map((name) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled);

  it('talks to the key both names list, looked up once per page load', async () => {
    regby.queueCodes('12345678');
    const fetchMock = stubNip05(BROKER_NAMES, regby.broker.pubkey);
    const user = renderApp();
    expect(BROKER_NAMES).toEqual(['regby-staging@regby.org', 'regby-staging@nostr.box']);
    expect(brokerStatus()).toBe('resolving');
    await pickRole(user, 'Merchant');
    // StrictMode's two effect runs, each asking both names; the first run is aborted.
    const asked = fetchMock.mock.calls.length;
    await generate(user, 'hello', '12345678');
    expect(lastAppClient().options.broker.pubkey).toBe(regby.broker.pubkey);
    await back(user);
    await back(user);
    expect(brokerStatus()).toBeUndefined();
    const banner = query('.banner');
    expect(banner.textContent).toBe('2 of 3 Services still working. Tech support notified.');
    expect(banner.getAttribute('title')).toContain(`\n${GUARDIAN} did not answer`);
    expect(fetchMock).toHaveBeenCalledTimes(asked);
  });

  // The SDK's own fetch does this; here so a custom fetch the app may pass later keeps it.
  it('asks each name past the HTTP cache, so a reload sees a changed key', async () => {
    const fetchMock = stubNip05(BROKER_NAMES, regby.broker.pubkey);
    renderApp();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    for (const [, init] of fetchMock.mock.calls) expect(init?.cache).toBe('no-store');
  });

  it('blocks with the dialog when the second name lists another key', async () => {
    stubNip05Names({ [FIRST_NAME]: regby.broker.pubkey, [SECOND_NAME]: 'cd'.repeat(32) });
    renderApp();
    expect(await screen.findByRole('alertdialog', { name: 'Service is out of order' })).toBeTruthy();
    expect(brokerStatus()).toBeUndefined();
    expect(rolesLocked()).toEqual([true, true]);
    expect(regby.appClients).toEqual([]);
  });

  it('stops when a lookup fails: no key, no role, no client', async () => {
    stubNip05Names({ [FIRST_NAME]: regby.broker.pubkey });
    renderApp();
    expect(await screen.findByRole('alertdialog', { name: 'Service is out of order' })).toBeTruthy();
    expect(brokerStatus()).toBeUndefined();
    expect(rolesLocked()).toEqual([true, true]);
    expect(regby.appClients).toEqual([]);
  });
});

/** The reports so far that open with `headline`, once there is one. */
const reported = (headline: string) =>
  waitFor(async () => {
    const found = (await regby.reports()).filter((report) => report.content.startsWith(headline));
    expect(found).not.toEqual([]);
    return found;
  });

/** What the SDK reports for a request or redeem the broker never answered. */
const TIMEOUT_REPORT = 'Middleware did not answer in time, might be unreachable';

describe('App: reports to Guardian', () => {
  it('reports a silent broker source before any role is picked, once, with what each source named', async () => {
    renderApp();
    const [report, ...rest] = await reported('ReGBY is 2of3');
    const key = `${npub(regby.broker.pubkey)}\n${regby.broker.pubkey}`;
    expect(report?.content).toContain(
      `\n\n${FIRST_NAME}\n${key}\n\n${SECOND_NAME}\n${key}\n\n${GUARDIAN}\ndid not answer, or named no usable key\n\nApp: regby-web `,
    );
    expect(rest).toEqual([]);
    expect(regby.appClients).toEqual([]);
  });

  it('reports a broker key that blocks the page', async () => {
    const other = 'cd'.repeat(32);
    stubNip05Names({ [FIRST_NAME]: regby.broker.pubkey, [SECOND_NAME]: other });
    renderApp();
    const [report] = await reported('ReGBY is out of order');
    expect(report?.content).toContain(`${SECOND_NAME}\n${npub(other)}\n${other}`);
  });

  it('reports from a throwaway key, never asking the signed-in user to sign', async () => {
    const extension = fakeExtension();
    const signEvent = vi.spyOn(extension.provider, 'signEvent');
    installExtension(extension.provider);
    renderApp();
    const [report] = await reported('ReGBY is 2of3');
    // Wait for the sign-in, so the extension could have been asked.
    const merchant = await screen.findByRole<HTMLButtonElement>('button', { name: 'Merchant Role' });
    await waitFor(() => expect(merchant.disabled).toBe(false));
    expect(signEvent).not.toHaveBeenCalled();
    expect(report?.pubkey).not.toBe(extension.signer.pubkey);
    expect(report?.content).not.toContain(extension.signer.pubkey);
  });

  it('reports a broker that does not answer in time, and no other error met in a role', async () => {
    // Long enough for the busy round trip too, which comes first.
    sdk.connect = (options) => regby.connect({ ...options, timeouts: { requestMs: 1_000 } });
    regby.broker.setBusy(true);
    const user = renderApp();
    await reported('ReGBY is 2of3');
    await pickRole(user, 'Merchant');
    await user.type(field(), 'hello');
    await user.click(screen.getByRole('button', { name: 'Generate Code' }));
    await screen.findByText(REGBY_ERROR_TEXT.regby_code_busy);
    regby.broker.stop();
    await user.click(screen.getByRole('button', { name: 'Generate Code' }));
    await screen.findByText(REGBY_ERROR_TEXT.timeout);
    const [report] = await reported(TIMEOUT_REPORT);
    expect(report?.content).not.toContain('hello');
    // The reporter sends one report at a time, in order: a busy report would be in by now.
    const headlines = (await regby.reports()).map(({ content }) => content.split('\n')[0]);
    expect(headlines).toEqual(['ReGBY is 2of3', TIMEOUT_REPORT]);
  });
});

// Off in every build for now; kept working for when it is wanted.
describe('App: reports to Guardian, role errors switched on', () => {
  beforeEach(() => {
    config.reportRoleErrors = true;
  });

  it("reports an error from a throwaway key, even once the role is left, and without the text or the user's npub", async () => {
    regby.broker.setBusy(true);
    const extension = fakeExtension();
    installExtension(extension.provider);
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await user.type(field(), 'Wi-Fi: hunter2');
    await user.click(screen.getByRole('button', { name: 'Generate Code' }));
    await screen.findByText(REGBY_ERROR_TEXT.regby_code_busy);
    await back(user);
    expect(lastAppClient().closed).toBe(true);
    const [report] = await reported('Error while requesting a code: regby_code_busy');
    expect(report?.pubkey).not.toBe(extension.signer.pubkey);
    expect(report?.content).not.toContain('hunter2');
    expect(report?.content).not.toContain(extension.signer.pubkey);
  });

  it('reports a conflict, without the code', async () => {
    regby.queueCodes('12345678');
    const user = renderApp();
    await pickRole(user, 'Merchant');
    await generate(user, 'hello', '12345678');
    await regby.peer().redeem('12345678');
    await expect(regby.peer().redeem('12345678')).rejects.toMatchObject({ reason: 'regby_code_already_redeemed' });
    const [report] = await reported('Code conflict: ');
    expect(report?.content).not.toContain('12345678');
  });
});
