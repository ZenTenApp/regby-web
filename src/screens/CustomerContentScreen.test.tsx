/** @vitest-environment jsdom */
import { generateLocalSigner } from '@regby/sdk/signers';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { npub, shortNpub } from '@/lib/npub';
import { query, stubClipboard } from '@/test/dom';

import { CustomerContentScreen } from './CustomerContentScreen';

const MERCHANT = generateLocalSigner().pubkey;
const HIDDEN_HINT = 'Hidden characters were removed from the display. Copy keeps the original.';
const PAIRING_NOTE = 'No content provided. Intended only for pairing npubs.';

function setup(content: string) {
  const onBack = vi.fn();
  render(<CustomerContentScreen content={content} code="12345678" from={MERCHANT} onBack={onBack} />);
  return { onBack };
}

const body = () => query('.content-panel-body');

describe('CustomerContentScreen', () => {
  it("shows the merchant's text exactly, line breaks and spacing kept", () => {
    setup('Wi-Fi\n  password: hunter2  ');
    expect(body().textContent).toBe('Wi-Fi\n  password: hunter2  ');
  });

  it('renders broker-supplied markup as text, never as HTML', () => {
    const attack = '<img src=x onerror="alert(1)"><a href="javascript:alert(2)">click</a>';
    setup(attack);
    expect(body().textContent).toBe(attack);
    expect(body().querySelector('img, a, script')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('names and copies the merchant', async () => {
    const clipboard = stubClipboard();
    setup('hi');
    expect(document.querySelector('.content-panel-from')?.textContent).toBe(`From: ${shortNpub(MERCHANT)}`);
    await userEvent.click(screen.getByRole('button', { name: 'Copy merchant npub' }));
    expect(clipboard.writeText).toHaveBeenCalledWith(npub(MERCHANT));
  });

  it('copies the text verbatim', async () => {
    const clipboard = stubClipboard();
    setup('line 1\nline 2');
    await userEvent.click(screen.getByRole('button', { name: 'Copy Content' }));
    expect(clipboard.writeText).toHaveBeenCalledWith('line 1\nline 2');
    expect(screen.queryByText(PAIRING_NOTE)).toBeNull();
  });

  it('hides invisible characters on screen but copies the original', async () => {
    const clipboard = stubClipboard();
    const content = 'pay\u200b to\u202e me';
    setup(content);
    expect(body().textContent).not.toBe(content);
    expect(body().textContent).not.toMatch(/[\u200b\u202e]/);
    expect(screen.getByText(HIDDEN_HINT)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Copy Content' }));
    expect(clipboard.writeText).toHaveBeenCalledWith(content);
  });

  it('shows no hidden-character hint for plain text', () => {
    setup('plain');
    expect(screen.queryByText(HIDDEN_HINT)).toBeNull();
  });

  it.each(['', '  \n '])('treats %j as a pairing with nothing to copy', (content) => {
    setup(content);
    expect(screen.getByText(PAIRING_NOTE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy Content' })).toBeNull();
    expect(body().textContent).toBe('');
  });

  it('shows the code it redeemed', () => {
    setup('hi');
    expect(screen.getByRole('img', { name: 'ReGBY code 12345678' })).toBeTruthy();
  });

  it('starts over from Clear or Back', async () => {
    const { onBack } = setup('hi');
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(2);
  });
});
