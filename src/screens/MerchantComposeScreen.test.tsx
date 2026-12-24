/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CLIPBOARD_BLOCKED_TEXT as BLOCKED } from '@/lib/clipboard';
import { REGBY_ERROR_TEXT } from '@/services/regby/errors';
import { query, stubClipboard } from '@/test/dom';

import { MerchantComposeScreen } from './MerchantComposeScreen';

const LIMIT_TEXT = 'Limit reached, 1000 characters maximum.';
const TOO_LONG_TEXT = 'Too long to send: line breaks, quotes and some characters take extra room.';

interface Options {
  draft?: string;
  busy?: boolean;
  error?: string | null;
  showQr?: boolean;
}

function setup({ draft = '', busy = false, error = null, showQr = true }: Options = {}) {
  const user = userEvent.setup();
  const handlers = {
    onDraft: vi.fn<(text: string) => void>(),
    onShowQr: vi.fn<(show: boolean) => void>(),
    onGenerate: vi.fn<(content: string) => void>(),
    onDismissError: vi.fn(),
    onBack: vi.fn(),
  };
  // The draft is the flow's state; held here as MerchantFlow holds it.
  function Harness() {
    const [text, setText] = useState(draft);
    return (
      <MerchantComposeScreen
        {...handlers}
        draft={text}
        onDraft={(next) => {
          setText(next);
          handlers.onDraft(next);
        }}
        showQr={showQr}
        busy={busy}
        error={error}
      />
    );
  }
  render(<Harness />);
  return { user, ...handlers };
}

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Content to share' });
const count = () => query('#content-count');
const generate = () => screen.getByRole<HTMLButtonElement>('button', { name: /Generat/ });

describe('MerchantComposeScreen: the text', () => {
  it('opens on the field, empty, capped at 1000 characters', () => {
    setup();
    expect(document.activeElement).toBe(field());
    expect(field().maxLength).toBe(1000);
    expect(count().firstElementChild?.textContent).toBe('0/1000');
    expect(count().dataset.full).toBe('false');
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });

  it('counts what is typed', async () => {
    const { user, onDraft } = setup();
    await user.type(field(), 'Wi-Fi: cafe');
    expect(onDraft).toHaveBeenLastCalledWith('Wi-Fi: cafe');
    expect(count().firstElementChild?.textContent).toBe('11/1000');
  });

  it('says when the cap is reached', () => {
    setup({ draft: 'x'.repeat(1000) });
    expect(screen.getByRole('status').textContent).toBe(LIMIT_TEXT);
    expect(count().dataset.full).toBe('true');
    expect(generate().disabled).toBe(false);
  });

  it('is not full one character short of the cap', () => {
    setup({ draft: 'x'.repeat(999) });
    expect(screen.queryByText(LIMIT_TEXT)).toBeNull();
  });

  it('refuses text under the cap that is too big for the relays', () => {
    setup({ draft: '"'.repeat(600) });
    expect(screen.getByRole('status').textContent).toBe(TOO_LONG_TEXT);
    expect(count().dataset.full).toBe('true');
    expect(generate().disabled).toBe(true);
  });

  it('drops a failure once the text changes', async () => {
    const { user, onDismissError } = setup({ draft: 'a', error: REGBY_ERROR_TEXT.regby_code_busy });
    expect(screen.getByText(REGBY_ERROR_TEXT.regby_code_busy).className).toBe('error');
    await user.type(field(), 'b');
    expect(onDismissError).toHaveBeenCalledOnce();
  });

  it('does not dismiss an error that is not there', async () => {
    const { user, onDismissError } = setup();
    await user.type(field(), 'b');
    expect(onDismissError).not.toHaveBeenCalled();
  });
});

describe('MerchantComposeScreen: Paste and Clear', () => {
  it('pastes the clipboard into an empty field', async () => {
    const { user, onDraft } = setup();
    stubClipboard({ text: 'from the clipboard' });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(onDraft).toHaveBeenLastCalledWith('from the clipboard');
    expect(screen.queryByRole('button', { name: 'Paste' })).toBeNull();
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });

  it('caps a paste at 1000 characters, which the field would not', async () => {
    const { user, onDraft } = setup();
    stubClipboard({ text: 'y'.repeat(1500) });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(onDraft).toHaveBeenLastCalledWith('y'.repeat(1000));
  });

  it('says when the browser blocks the read', async () => {
    const { user, onDraft } = setup();
    stubClipboard({ refuseRead: true });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(screen.getByText(BLOCKED)).toBeTruthy();
    expect(onDraft).not.toHaveBeenCalled();
  });

  it('clears the text and the paste hint', async () => {
    const { user, onDraft } = setup();
    stubClipboard({ refuseRead: true });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    await user.type(field(), 'x');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onDraft).toHaveBeenLastCalledWith('');
    expect(screen.queryByText(BLOCKED)).toBeNull();
    expect(screen.getByRole('button', { name: 'Paste' })).toBeTruthy();
  });
});

describe('MerchantComposeScreen: output options', () => {
  it('toggles the QR, with ReGBY always on and GlueCodes not built', async () => {
    const { user, onShowQr } = setup({ showQr: true });
    await user.click(screen.getByRole('switch', { name: 'QR' }));
    expect(onShowQr).toHaveBeenCalledWith(false);
    const regby = screen.getByRole<HTMLInputElement>('switch', { name: 'ReGBY' });
    const glue = screen.getByRole<HTMLInputElement>('switch', { name: 'GlueCodes' });
    expect([regby.checked, regby.disabled]).toEqual([true, true]);
    expect([glue.checked, glue.disabled]).toEqual([false, true]);
  });
});

describe('MerchantComposeScreen: generating', () => {
  it('asks for a code for the text', async () => {
    const { user, onGenerate } = setup({ draft: 'hello' });
    await user.click(generate());
    expect(onGenerate).toHaveBeenCalledWith('hello');
  });

  it('allows an empty text, for pairing only', async () => {
    const { user, onGenerate } = setup();
    expect(generate().textContent).toBe('Generate Code');
    await user.click(generate());
    expect(onGenerate).toHaveBeenCalledWith('');
  });

  it('holds every control while a code is on its way', () => {
    setup({ draft: 'hello', busy: true });
    expect(generate().textContent).toBe('Generating…');
    expect(generate().querySelector('.spinner')).not.toBeNull();
    expect(generate().disabled).toBe(true);
    expect(field().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Clear' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('switch', { name: 'QR' }).disabled).toBe(true);
  });

  it('holds Paste too while busy', () => {
    setup({ busy: true });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Paste' }).disabled).toBe(true);
  });

  it('goes Back', async () => {
    const { user, onBack } = setup();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
