/** @vitest-environment jsdom */
import type { Envelope } from '@regby/sdk/client';
import { generateLocalSigner, type RegbySigner } from '@regby/sdk/signers';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { REFRESH_AFTER_MS } from '@/components/BrokerDownDialog';
import { REGBY_BROKER_LABEL, REGBY_BROKER_SOURCES } from '@/config/regby';
import { npub, shortNpub } from '@/lib/npub';
import type { LoginState } from '@/lib/use-login';
import type { BrokerKey } from '@regby/sdk/broker-key';
import { query } from '@/test/dom';

import { LoginScreen } from './LoginScreen';

const DEMO: LoginState = { status: 'ready', signer: generateLocalSigner(), source: 'demo', notice: null };

// The test build's own sources, so the card's texts read as one broker's.
const [FIRST = '', SECOND = '', GUARDIAN = ''] = REGBY_BROKER_SOURCES.map((source) => source.label);
const BROKER_KEY = 'ab'.repeat(32);
// The card never reads `answers`: they are for reports.
const RESOLVED: BrokerKey = { status: 'resolved', pubkey: BROKER_KEY, by: [FIRST, SECOND, GUARDIAN], against: [], unanswered: [], answers: [] };

function renderLogin(login: LoginState, envelope: Envelope = 'nip17', broker: BrokerKey = RESOLVED) {
  const props = { onEnvelope: vi.fn(), onRole: vi.fn(), onSkipExtension: vi.fn(), onRefresh: vi.fn() };
  render(<LoginScreen login={login} envelope={envelope} broker={broker} {...props} />);
  return props;
}

const heading = () => document.querySelector('.login-heading');
const roleButton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const spinner = () => heading()?.querySelector('.spinner') ?? null;

describe('LoginScreen', () => {
  it('waits for a signer with the roles held, both envelopes left open', () => {
    renderLogin({ status: 'detecting' });
    expect(heading()?.textContent).toBe('Looking for a Nostr signer…');
    expect(spinner()).not.toBeNull();
    expect(roleButton('Merchant Role').disabled).toBe(true);
    expect(roleButton('Customer Role').disabled).toBe(true);
    expect(screen.getAllByRole<HTMLButtonElement>('radio').map((radio) => radio.disabled)).toEqual([false, false]);
    expect(screen.queryByRole('button', { name: 'Use a demo key instead' })).toBeNull();
    expect(document.querySelector('.note')).toBeNull();
  });

  it('offers a way out of an extension prompt that never settles', async () => {
    const { onSkipExtension } = renderLogin({ status: 'prompting' });
    expect(heading()?.textContent).toBe('Approve the login in your signer…');
    expect(document.querySelector('.note')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Use a demo key instead' }));
    expect(onSkipExtension).toHaveBeenCalledOnce();
  });

  it('names the extension key it signed in with', () => {
    const signer = generateLocalSigner();
    renderLogin({ status: 'ready', signer, source: 'extension', notice: null });
    expect(heading()?.textContent).toBe(`Signed in as ${shortNpub(signer.pubkey)}`);
    expect(spinner()).toBeNull();
  });

  it('offers the roles on a demo key, merchant first', async () => {
    const { onRole } = renderLogin(DEMO);
    expect(heading()?.textContent).toBe('Select DEMO mode');
    const roles = screen.getAllByRole('button', { name: /Role$/ });
    expect(roles.map((role) => role.textContent)).toEqual(['Merchant Role', 'Customer Role']);
    // One "or", between the two.
    const stack = query('.stack');
    expect([...stack.children].map((child) => child.textContent)).toEqual(['Merchant Role', 'or', 'Customer Role']);
    expect(document.querySelector('.note')).toBeNull();
    await userEvent.click(roleButton('Customer Role'));
    await userEvent.click(roleButton('Merchant Role'));
    expect(onRole.mock.calls).toEqual([['customer'], ['merchant']]);
  });

  it('says why an extension was passed over', () => {
    renderLogin({ ...DEMO, notice: 'Your signer did not log in, so this is a demo key.' });
    expect(screen.getByText('Your signer did not log in, so this is a demo key.').className).toBe('note');
  });

  it('shows the envelope in use and reports a pick', async () => {
    const { onEnvelope } = renderLogin(DEMO, 'nip04');
    expect(screen.getByRole('radio', { name: 'NIP-04' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'NIP-17' }).getAttribute('aria-checked')).toBe('false');
    await userEvent.click(screen.getByRole('radio', { name: 'NIP-17' }));
    expect(onEnvelope).toHaveBeenCalledWith('nip17');
  });

  it('disables the envelope whose cipher the signer lacks', () => {
    const signer: RegbySigner = { ...generateLocalSigner(), nip44: null };
    renderLogin({ status: 'ready', signer, source: 'extension', notice: null }, 'nip04');
    expect(screen.getByRole<HTMLButtonElement>('radio', { name: 'NIP-17' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('radio', { name: 'NIP-04' }).disabled).toBe(false);
  });

  const rolesLocked = () => [roleButton('Merchant Role').disabled, roleButton('Customer Role').disabled];

  it('names the broker its sources agreed on, its npub and sources on hover', () => {
    renderLogin(DEMO);
    const broker = query('.broker-id');
    expect(broker.textContent).toBe(`Broker: ${REGBY_BROKER_LABEL}`);
    expect(broker.getAttribute('title')).toBe(
      `${npub(BROKER_KEY)}\nConfirmed by ${FIRST}, ${SECOND}, ${GUARDIAN}`,
    );
    expect(broker.getAttribute('data-status')).toBe('resolved');
    expect(rolesLocked()).toEqual([false, false]);
  });

  it.each([
    ['against', 'names another key'],
    ['unanswered', 'did not answer'],
  ] as const)('warns of a source in %s while the other two agree, and carries on', (list, says) => {
    renderLogin(DEMO, 'nip17', { ...RESOLVED, by: [FIRST, GUARDIAN], [list]: [SECOND] });
    const banner = screen.getByRole('status');
    expect(banner.textContent).toBe(`2 of ${REGBY_BROKER_SOURCES.length} Services still working. Tech support notified.`);
    expect(banner.getAttribute('title')).toBe(`${npub(BROKER_KEY)}\nConfirmed by ${FIRST}, ${GUARDIAN}\n${SECOND} ${says}`);
    expect(document.querySelector('.broker-id')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(rolesLocked()).toEqual([false, false]);
  });

  // Three sources and a quorum of 2 leave room for one warning; a longer
  // source list can carry both, and they read as one line on hover.
  it('joins both warnings for a longer source list', () => {
    renderLogin(DEMO, 'nip17', { ...RESOLVED, by: [FIRST, GUARDIAN], against: [SECOND], unanswered: ['fourth'] });
    expect(screen.getByRole('status').getAttribute('title')).toBe(
      `${npub(BROKER_KEY)}\nConfirmed by ${FIRST}, ${GUARDIAN}\n${SECOND} names another key; fourth did not answer`,
    );
  });

  it('holds the roles while the broker is looked up', () => {
    renderLogin(DEMO, 'nip17', { status: 'resolving' });
    const broker = query('.broker-id');
    expect(broker.textContent).toBe(`Broker: ${REGBY_BROKER_LABEL}`);
    expect(broker.getAttribute('title')).toBeNull();
    expect(broker.querySelector('.spinner')).not.toBeNull();
    expect(rolesLocked()).toEqual([true, true]);
  });

  const dialog = () => screen.queryByRole('alertdialog', { name: 'Service is out of order' });
  const countdown = () => screen.getByText(/^Refreshing in/).textContent;

  it('blocks on sources that disagree, with a dialog over the card', () => {
    renderLogin(DEMO, 'nip17', { status: 'mismatch', sources: [FIRST, SECOND], answers: [] });
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('alertdialog', { description: 'Tech support notified.' })).toBe(dialog());
    expect(document.activeElement).toBe(dialog());
    expect(query('.contents').hasAttribute('inert')).toBe(true);
    expect(query('.broker-id').textContent).toBe(`Broker keys do not match (${FIRST}, ${SECOND}). ReGBY is blocked.`);
    expect(query('.broker-id').getAttribute('data-status')).toBe('mismatch');
    expect(document.body.textContent).not.toContain('npub1');
    expect(rolesLocked()).toEqual([true, true]);
  });

  it('stops at a failed broker lookup, with no key to fall back on', () => {
    renderLogin(DEMO, 'nip17', { status: 'failed', answers: [] });
    expect(dialog()).not.toBeNull();
    expect(query('.broker-id').textContent).toBe(`Could not verify broker ${REGBY_BROKER_LABEL}. Reload to try again.`);
    expect(document.body.textContent).not.toContain('npub1');
    expect(rolesLocked()).toEqual([true, true]);
  });

  it('reloads once the dialog counts down, to ask the sources again', () => {
    vi.useFakeTimers({ now: 1_700_000_000_000 });
    const { onRefresh } = renderLogin(DEMO, 'nip17', { status: 'failed', answers: [] });
    expect(countdown()).toBe('Refreshing in 1:00');
    act(() => vi.advanceTimersByTime(3_000));
    expect(countdown()).toBe('Refreshing in 0:57');
    expect(onRefresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(REFRESH_AFTER_MS - 3_000));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  // Fake timers from the start, so the countdown's own timers are the ones
  // closing must stop. `fireEvent`, as user-event waits on real timers.
  it.each([
    ['its close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })],
  ] as const)('closes on %s, stops the countdown and leaves the card blocked', (_, close) => {
    vi.useFakeTimers();
    const { onRefresh } = renderLogin(DEMO, 'nip17', { status: 'mismatch', sources: [FIRST, SECOND], answers: [] });
    act(() => vi.advanceTimersByTime(REFRESH_AFTER_MS / 2));
    close();
    expect(dialog()).toBeNull();
    expect(query('.contents').hasAttribute('inert')).toBe(false);
    expect(query('.broker-id').getAttribute('data-status')).toBe('mismatch');
    expect(rolesLocked()).toEqual([true, true]);
    act(() => vi.advanceTimersByTime(REFRESH_AFTER_MS));
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('tints the envelope toggle by the pick', () => {
    renderLogin(DEMO, 'nip04');
    expect(screen.getByRole('radiogroup', { name: 'Encryption' }).getAttribute('data-value')).toBe('nip04');
  });

  it('carries the wordmark link and tagline', () => {
    renderLogin(DEMO);
    expect(screen.getByRole('link', { name: 'ReGBY' })).toBeTruthy();
    expect(screen.getByText('Simple Pairing for Messaging')).toBeTruthy();
  });
});
