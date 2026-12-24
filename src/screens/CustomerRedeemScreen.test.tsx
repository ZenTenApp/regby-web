/** @vitest-environment jsdom */
import type { RegbyErrorReason } from '@regby/sdk';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { codeBox, codeBoxValues } from '@/test/dom';

import { CustomerRedeemScreen } from './CustomerRedeemScreen';

interface Options {
  busy?: boolean;
  error?: RegbyErrorReason | null;
  onRedeem?: (code: string) => Promise<boolean>;
}

function setup({ busy = false, error = null, onRedeem = () => Promise.resolve(true) }: Options = {}) {
  const user = userEvent.setup();
  const handlers = { onRedeem: vi.fn(onRedeem), onDismissError: vi.fn(), onBack: vi.fn() };
  render(<CustomerRedeemScreen busy={busy} error={error} {...handlers} />);
  return { user, ...handlers };
}

describe('CustomerRedeemScreen: typing a code', () => {
  it('redeems on the eighth digit, with no submit button', async () => {
    const { user, onRedeem } = setup();
    await user.click(codeBox(1));
    await user.keyboard('1234567');
    expect(onRedeem).not.toHaveBeenCalled();
    await user.keyboard('8');
    expect(onRedeem).toHaveBeenCalledExactlyOnceWith('12345678');
    expect(screen.queryByRole('button', { name: /submit|redeem/i })).toBeNull();
  });

  it('waits for a gap left in a middle pair, then redeems the whole code', async () => {
    const { user, onRedeem } = setup();
    await user.click(codeBox(1));
    await user.keyboard('12');
    await user.click(codeBox(3));
    await user.keyboard('3456');
    // Eight slots, but box 2 is still empty.
    expect(onRedeem).not.toHaveBeenCalled();
    await user.click(codeBox(2));
    await user.keyboard('99');
    expect(onRedeem).toHaveBeenCalledExactlyOnceWith('12993456');
  });

  it('drops the keyboard so the result is not hidden behind it', async () => {
    const { user } = setup();
    await user.click(codeBox(1));
    await user.paste('12345678');
    expect(document.activeElement).toBe(document.body);
  });

  it.each([
    ['clears a refused code for the next one', false, ['', '', '', '']],
    ['keeps a redeemed code in the boxes', true, ['12', '34', '56', '78']],
  ])('%s', async (_case, worked, boxes) => {
    const { user } = setup({ onRedeem: () => Promise.resolve(worked) });
    await user.click(codeBox(1));
    await user.paste('12345678');
    expect(codeBoxValues()).toEqual(boxes);
  });

  it('shows progress in the frame and holds the boxes while redeeming', () => {
    setup({ busy: true });
    expect(screen.getByRole('status').textContent).toBe('Redeeming…');
    expect(codeBox(1).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Paste' }).disabled).toBe(true);
  });

  it('shows an empty frame before any redeem', () => {
    setup();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.content-panel-head')?.textContent).toBe('');
  });
});

describe('CustomerRedeemScreen: a failed redeem', () => {
  it.each([
    ['regby_code_expired', 'Code expired', 'Request and enter new code.'],
    ['regby_code_locked', 'Code locked', 'Request and enter new code.'],
    ['regby_code_not_found', 'Code not found', 'Request and enter new code.'],
    ['regby_code_already_redeemed', 'Error encountered', 'Request and enter new code.'],
    ['timeout', 'Error encountered', 'ReGBY did not answer in time. Try again.'],
    ['no-relay', 'Error encountered', 'Could not reach the ReGBY relays. Check your connection.'],
  ] as const)('draws %s with its title and advice', (reason, title, advice) => {
    setup({ error: reason });
    expect(document.querySelector('.content-panel-failure-title')?.textContent).toBe(title);
    expect(screen.getByRole('alert').textContent).toBe(`${title}. ${advice}`);
    expect(document.querySelector('.content-panel-failure-icon svg')).not.toBeNull();
  });

  it('clears the failure once the customer types again', async () => {
    const { user, onDismissError } = setup({ error: 'regby_code_not_found' });
    await user.click(codeBox(1));
    await user.keyboard('1');
    expect(onDismissError).toHaveBeenCalledOnce();
  });

  it('does not dismiss a failure that is not there', async () => {
    const { user, onDismissError } = setup();
    await user.click(codeBox(1));
    await user.keyboard('1');
    expect(onDismissError).not.toHaveBeenCalled();
  });

  it('goes Back to the empty frame from a failure, not to the role choice', async () => {
    const { user, onBack, onDismissError } = setup({ error: 'regby_code_expired' });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onDismissError).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('goes Back to the role choice from the empty frame', async () => {
    const { user, onBack, onDismissError } = setup();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(onDismissError).not.toHaveBeenCalled();
  });
});
