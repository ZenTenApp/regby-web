/** @vitest-environment jsdom */
import type { CodeSnapshot } from '@regby/sdk/client';
import { generateLocalSigner } from '@regby/sdk/signers';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { npub, shortNpub } from '@/lib/npub';
import { stubClipboard } from '@/test/dom';

import { MerchantCodeScreen } from './MerchantCodeScreen';

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const CUSTOMER = generateLocalSigner().pubkey;

function snapshot(change: Partial<CodeSnapshot> = {}): CodeSnapshot {
  return {
    phase: 'live',
    code: '12345678',
    expiresAt: NOW + 65_000,
    customer: null,
    textCheck: null,
    conflicts: 0,
    ...change,
  };
}

interface Options {
  snapshot?: CodeSnapshot | null;
  showQr?: boolean;
  busy?: boolean;
  error?: string | null;
  content?: string;
}

function setup({ snapshot: shown = snapshot(), showQr = false, busy = false, error = null, content = 'hello' }: Options = {}) {
  const handlers = { onRegenerate: vi.fn(), onBack: vi.fn() };
  render(<MerchantCodeScreen snapshot={shown} content={content} showQr={showQr} busy={busy} error={error} {...handlers} />);
  return handlers;
}

const codeLabel = () => document.querySelector('.code-groups')?.getAttribute('aria-label');
const bigGenerate = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'Generate' });

describe('MerchantCodeScreen: a live code', () => {
  it('shows the code with its countdown, copy and regenerate', async () => {
    vi.useFakeTimers({ now: NOW });
    const { onRegenerate } = setup();
    expect(codeLabel()).toBe('ReGBY code 12345678');
    expect(screen.getByText(/^Expires in/).textContent).toBe('Expires in 1:05');
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(bigGenerate()).toBeNull();
    expect(screen.queryByText('Code expired. Generate a new code.')).toBeNull();
    screen.getByRole('button', { name: 'Generate a new code' }).click();
    expect(onRegenerate).toHaveBeenCalledOnce();
  });

  it('counts down every second, padding the seconds', () => {
    vi.useFakeTimers({ now: NOW });
    setup({ snapshot: snapshot({ expiresAt: NOW + 10_000 }) });
    expect(screen.getByText(/^Expires in/).textContent).toBe('Expires in 0:10');
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText(/^Expires in/).textContent).toBe('Expires in 0:09');
  });

  it('copies the code', async () => {
    const clipboard = stubClipboard();
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(clipboard.writeText).toHaveBeenCalledWith('12345678');
  });

  it('holds regenerate while a new code is on its way', () => {
    setup({ busy: true });
    const regenerate = screen.getByRole<HTMLButtonElement>('button', { name: 'Generate a new code' });
    expect(regenerate.disabled).toBe(true);
    expect(regenerate.querySelector('.spinner')).not.toBeNull();
  });
});

describe('MerchantCodeScreen: a code that died', () => {
  it('blanks an expired code and offers Generate', () => {
    const { onRegenerate } = setup({ snapshot: snapshot({ phase: 'expired' }) });
    expect(screen.getByText('Code expired. Generate a new code.')).toBeTruthy();
    expect(codeLabel()).toBe('No ReGBY code');
    expect(screen.queryByText(/^Expires in/)).toBeNull();
    bigGenerate()?.click();
    expect(onRegenerate).toHaveBeenCalledOnce();
  });

  it('warns on a conflict and voids the code', () => {
    setup({ snapshot: snapshot({ phase: 'conflict', customer: CUSTOMER, conflicts: 1 }) });
    expect(screen.getByRole('alert').textContent).toBe('Warning Please confirm with customer.');
    expect(codeLabel()).toBe('No ReGBY code');
    expect(bigGenerate()).not.toBeNull();
    expect(screen.queryByText(/^Redeemed by/)).toBeNull();
  });

  it('shows Generate with no code yet, held while it is on its way', () => {
    setup({ snapshot: null, busy: true });
    expect(codeLabel()).toBe('No ReGBY code');
    expect(bigGenerate()?.disabled).toBe(true);
  });

  it('says why the new code failed', () => {
    setup({ snapshot: null, error: 'ReGBY did not answer in time. Try again.' });
    expect(screen.getByText('ReGBY did not answer in time. Try again.').className).toBe('error');
    expect(bigGenerate()?.disabled).toBe(false);
  });
});

describe('MerchantCodeScreen: a redeemed code', () => {
  it('names the customer, keeps the code, and copies their full npub', async () => {
    const clipboard = stubClipboard();
    setup({ snapshot: snapshot({ phase: 'redeemed', customer: CUSTOMER, textCheck: 'same' }) });
    const status = screen.getByText(/^Redeemed by/);
    expect(status.textContent).toBe(`Redeemed by ${shortNpub(CUSTOMER)}`);
    expect(status.dataset.tone).toBe('success');
    expect(codeLabel()).toBe('ReGBY code 12345678');
    expect(bigGenerate()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Copy customer npub' }));
    expect(clipboard.writeText).toHaveBeenCalledWith(npub(CUSTOMER));
  });

  it('flags a broker that delivered other text', () => {
    setup({ snapshot: snapshot({ phase: 'redeemed', customer: CUSTOMER, textCheck: 'different' }) });
    expect(screen.getByRole('alert').textContent).toContain('Text mismatch');
  });

  it('does not flag text it could not read', () => {
    setup({ snapshot: snapshot({ phase: 'redeemed', customer: CUSTOMER, textCheck: 'unreadable' }) });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('MerchantCodeScreen: the QR', () => {
  it('carries the text itself as a QR when enabled', async () => {
    setup({ showQr: true });
    expect(await screen.findByRole('img', { name: 'QR code of the shared text' })).toBeTruthy();
    expect(screen.getByText('or share ReGBY Code')).toBeTruthy();
  });

  it('keeps the QR after the code died, since the text stays valid', async () => {
    setup({ showQr: true, snapshot: snapshot({ phase: 'expired' }) });
    expect(await screen.findByRole('img', { name: 'QR code of the shared text' })).toBeTruthy();
  });

  it('leaves the QR out when disabled', () => {
    setup({ showQr: false });
    expect(screen.queryByRole('img', { name: /QR/ })).toBeNull();
    expect(screen.queryByText('or share ReGBY Code')).toBeNull();
  });
});

describe('MerchantCodeScreen: the header', () => {
  it('goes Back', () => {
    const { onBack } = setup();
    screen.getByRole('button', { name: 'Back' }).click();
    expect(onBack).toHaveBeenCalledOnce();
  });
});
