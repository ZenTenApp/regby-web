/** @vitest-environment jsdom */
import type { Envelope } from '@regby/sdk/client';
import { generateLocalSigner, type RegbySigner } from '@regby/sdk/signers';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { shortNpub } from '@/lib/npub';
import type { LoginState } from '@/lib/use-login';
import { query } from '@/test/dom';

import { LoginScreen } from './LoginScreen';

const DEMO: LoginState = { status: 'ready', signer: generateLocalSigner(), source: 'demo', notice: null };

function renderLogin(login: LoginState, envelope: Envelope = 'nip17') {
  const props = { onEnvelope: vi.fn(), onRole: vi.fn(), onSkipExtension: vi.fn() };
  render(<LoginScreen login={login} envelope={envelope} {...props} />);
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

  it('carries the wordmark link and tagline', () => {
    renderLogin(DEMO);
    expect(screen.getByRole('link', { name: 'ReGBY' })).toBeTruthy();
    expect(screen.getByText('Simple Nostr Pairing Communications Protocol')).toBeTruthy();
  });
});
