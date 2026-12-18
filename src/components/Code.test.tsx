/** @vitest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CLIPBOARD_BLOCKED_TEXT as BLOCKED } from '@/lib/clipboard';
import { codeBox, codeBoxValues, stubClipboard } from '@/test/dom';

import { CodeDisplay, CodeInput, isCompleteCode } from './Code';

describe('CodeDisplay', () => {
  it('shows the code as four pairs and names it whole', () => {
    render(<CodeDisplay code="12345678" />);
    const code = screen.getByRole('img', { name: 'ReGBY code 12345678' });
    const boxes = [...code.querySelectorAll('.code-box')];
    expect(boxes.map((box) => box.textContent)).toEqual(['12', '34', '56', '78']);
    expect(boxes.every((box) => box.getAttribute('data-empty') === 'false')).toBe(true);
  });

  it('draws empty placeholders for no code', () => {
    render(<CodeDisplay code="" />);
    const code = screen.getByRole('img', { name: 'No ReGBY code' });
    const boxes = [...code.querySelectorAll('.code-box')];
    expect(boxes).toHaveLength(4);
    expect(boxes.every((box) => box.textContent === '' && box.getAttribute('data-empty') === 'true')).toBe(true);
  });

  it('colours each pair from its own token', () => {
    render(<CodeDisplay code="12345678" />);
    const bars = [...document.querySelectorAll<HTMLElement>('.code-group')].map((group) =>
      group.style.getPropertyValue('--bar'),
    );
    expect(bars).toEqual(['var(--code-1)', 'var(--code-2)', 'var(--code-3)', 'var(--code-4)']);
  });
});

/** CodeInput is controlled; this holds its value as the redeem screen does. */
function Controlled({ initial = '', disabled = false, onChange }: { initial?: string; disabled?: boolean; onChange: (entry: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CodeInput
        value={value}
        disabled={disabled}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
      <textarea aria-label="Elsewhere" />
    </>
  );
}

function setup(props: { initial?: string; disabled?: boolean } = {}) {
  const user = userEvent.setup();
  const onChange = vi.fn<(entry: string) => void>();
  render(<Controlled {...props} onChange={onChange} />);
  return { user, onChange };
}

/** Pastes `text` onto the page, outside any field; returns the event to check what took it. */
function pastePage(text: string): Event {
  const paste = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(paste, 'clipboardData', { value: { getData: () => text } });
  document.body.dispatchEvent(paste);
  return paste;
}

/** A digit and a paste with nothing focused: what the page listeners would take. */
function typeAndPasteOnPage(): void {
  fireEvent.keyDown(document.body, { key: '1' });
  pastePage('12345678');
}

describe('CodeInput: typing in the boxes', () => {
  it('asks for a numeric one-time code, and names each box for the browser', () => {
    setup();
    for (const n of [1, 2, 3, 4]) {
      expect(codeBox(n).getAttribute('inputmode')).toBe('numeric');
      expect(codeBox(n).getAttribute('autocomplete')).toBe('one-time-code');
      expect(codeBox(n).name).toBe(`code-${n}`);
    }
  });

  it('is not focused on its own, so the phone keyboard stays down', () => {
    setup();
    expect(document.activeElement).toBe(document.body);
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });

  it('waits for the second digit before moving to the next box', async () => {
    const { user } = setup();
    await user.click(codeBox(1));
    await user.keyboard('1');
    expect(document.activeElement).toBe(codeBox(1));
  });

  it('types into an empty middle box without stepping back', async () => {
    const { user, onChange } = setup({ initial: '12' });
    await user.click(codeBox(2));
    await user.keyboard('3');
    expect(onChange).toHaveBeenLastCalledWith('123');
    expect(document.activeElement).toBe(codeBox(2));
  });

  it('deletes within a box that still has a digit', async () => {
    const { user, onChange } = setup({ initial: '123' });
    await user.click(codeBox(2));
    await user.keyboard('{Backspace}');
    expect(onChange).toHaveBeenLastCalledWith('12');
    expect(document.activeElement).toBe(codeBox(2));
  });

  it('steps back with Backspace from an empty box, without deleting in the box before', () => {
    setup({ initial: '12' });
    codeBox(2).focus();
    expect(fireEvent.keyDown(codeBox(2), { key: 'Backspace' })).toBe(false);
    expect(document.activeElement).toBe(codeBox(1));
    expect(codeBox(1).value).toBe('12');
  });

  it('caps a box at two digits whatever lands in it, such as autofill', () => {
    const { onChange } = setup();
    fireEvent.change(codeBox(1), { target: { value: '123' } });
    expect(onChange).toHaveBeenLastCalledWith('12');
  });

  it('advances box by box to a full code, then leaves focus alone', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(1));
    await user.keyboard('1234');
    expect(document.activeElement).toBe(codeBox(3));
    await user.keyboard('5678');
    expect(codeBoxValues()).toEqual(['12', '34', '56', '78']);
    expect(onChange).toHaveBeenLastCalledWith('12345678');
  });

  it('drops anything that is not a digit', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(1));
    await user.keyboard('a1-');
    expect(onChange).toHaveBeenLastCalledWith('1');
    expect(codeBoxValues()).toEqual(['1', '', '', '']);
  });

  it('stays put on Backspace in the first box', async () => {
    const { user } = setup();
    await user.click(codeBox(1));
    await user.keyboard('{Backspace}');
    expect(document.activeElement).toBe(codeBox(1));
  });

  it('replaces a middle pair in place, one key at a time', async () => {
    const { user, onChange } = setup({ initial: '123456' });
    await user.tripleClick(codeBox(2));
    await user.keyboard('9');
    // The short pair keeps a gap; the pairs after it stay where they were.
    expect(codeBoxValues()).toEqual(['12', '9', '56', '']);
    expect(onChange).toHaveBeenLastCalledWith('129 56');
    await user.keyboard('9');
    expect(codeBoxValues()).toEqual(['12', '99', '56', '']);
    expect(onChange).toHaveBeenLastCalledWith('129956');
  });

  it('types into a later box without pulling its digits forward', async () => {
    const { user, onChange } = setup({ initial: '12' });
    await user.click(codeBox(3));
    await user.keyboard('5');
    expect(codeBoxValues()).toEqual(['12', '', '5', '']);
    expect(onChange).toHaveBeenLastCalledWith('12  5');
  });

  it('empties a first box without moving the rest', async () => {
    const { user, onChange } = setup({ initial: '1234' });
    await user.tripleClick(codeBox(1));
    await user.keyboard('{Backspace}');
    expect(codeBoxValues()).toEqual(['', '34', '', '']);
    expect(onChange).toHaveBeenLastCalledWith('  34');
  });

  it('replaces a middle pair in place when it changes in one edit', () => {
    const { onChange } = setup({ initial: '123456' });
    fireEvent.change(codeBox(2), { target: { value: '99' } });
    expect(onChange).toHaveBeenLastCalledWith('129956');
    expect(document.activeElement).toBe(codeBox(3));
  });

  it('does not advance past the last box', () => {
    const { onChange } = setup({ initial: '123456' });
    codeBox(4).focus();
    fireEvent.change(codeBox(4), { target: { value: '78' } });
    expect(onChange).toHaveBeenLastCalledWith('12345678');
    expect(document.activeElement).toBe(codeBox(4));
  });
});

describe('CodeInput: paste', () => {
  it('fills from the first box whichever box takes the paste', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(3));
    await user.paste('1234 5678');
    expect(onChange).toHaveBeenLastCalledWith('12345678');
    expect(codeBoxValues()).toEqual(['12', '34', '56', '78']);
  });

  it('puts the caret where the next digit goes after a partial paste', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(1));
    await user.paste('123');
    expect(onChange).toHaveBeenLastCalledWith('123');
    expect(document.activeElement).toBe(codeBox(2));
  });

  it('keeps only the first eight digits', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(1));
    await user.paste('1234567890');
    expect(onChange).toHaveBeenLastCalledWith('12345678');
  });

  it('leaves a paste with anything but digits to the box, which keeps only digits', async () => {
    const { user, onChange } = setup();
    await user.click(codeBox(1));
    await user.paste('code: 12');
    expect(onChange.mock.calls.every(([digits]) => /^\d*$/.test(digits))).toBe(true);
  });

  it('takes the paste over from the box', () => {
    setup();
    const paste = { clipboardData: { getData: () => '12345678' } };
    expect(fireEvent.paste(codeBox(3), paste)).toBe(false);
  });
});

describe('CodeInput: keys with nothing focused', () => {
  it('lands typed digits in the code', async () => {
    const { user, onChange } = setup();
    await user.keyboard('42');
    expect(onChange).toHaveBeenLastCalledWith('42');
    expect(document.activeElement).toBe(codeBox(2));
  });

  it('deletes the last digit on Backspace', async () => {
    const { user, onChange } = setup({ initial: '123' });
    await user.keyboard('{Backspace}');
    expect(onChange).toHaveBeenLastCalledWith('12');
  });

  it('fills the first gap before the end', async () => {
    const { user, onChange } = setup({ initial: '129 56' });
    await user.keyboard('4');
    expect(onChange).toHaveBeenLastCalledWith('129456');
    expect(document.activeElement).toBe(codeBox(4));
  });

  it('fills the last gap of an otherwise full code, and leaves it unfocused', async () => {
    const { user, onChange } = setup({ initial: '1234 678' });
    await user.keyboard('5');
    expect(onChange).toHaveBeenLastCalledWith('12345678');
    expect(document.activeElement).toBe(document.body);
  });

  it('puts the caret at the first gap after a Backspace', async () => {
    const { user, onChange } = setup({ initial: '12  5' });
    await user.keyboard('{Backspace}');
    // No trailing gap is left behind.
    expect(onChange).toHaveBeenLastCalledWith('12');
    expect(document.activeElement).toBe(codeBox(2));
  });

  it('ignores digits past a full code', async () => {
    const { user, onChange } = setup({ initial: '12345678' });
    await user.keyboard('9');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores shortcuts and other keys', async () => {
    const { user, onChange } = setup();
    await user.keyboard('{Control>}1{/Control}{Meta>}2{/Meta}{Alt>}3{/Alt}x{Enter}{F1}{F12}');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('leaves keys typed in another field to that field', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('textbox', { name: 'Elsewhere' }));
    await user.keyboard('12');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('respects a key another handler already took', () => {
    const { onChange } = setup();
    const event = new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true });
    event.preventDefault();
    document.body.dispatchEvent(event);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes a paste into the page', async () => {
    const { user, onChange } = setup();
    await user.paste('87654321');
    expect(onChange).toHaveBeenLastCalledWith('87654321');
  });

  it.each(['hello', 'code 12345678', '12345678 code'])('leaves a page paste of %j alone', async (text) => {
    const { user, onChange } = setup();
    await user.paste(text);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes a page paste over from the page', () => {
    setup();
    expect(pastePage('12345678').defaultPrevented).toBe(true);
  });

  it('leaves a paste into another field to that field', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('textbox', { name: 'Elsewhere' }));
    await user.paste('12345678');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops listening once disabled, and once gone', () => {
    const onChange = vi.fn();
    const { rerender, unmount } = render(<CodeInput value="" onChange={onChange} disabled={false} />);
    rerender(<CodeInput value="" onChange={onChange} disabled />);
    typeAndPasteOnPage();
    expect(onChange).not.toHaveBeenCalled();
    rerender(<CodeInput value="" onChange={onChange} disabled={false} />);
    unmount();
    typeAndPasteOnPage();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('starts disabled with nothing bound', () => {
    const { onChange } = setup({ disabled: true });
    typeAndPasteOnPage();
    expect(onChange).not.toHaveBeenCalled();
    expect(codeBox(1).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Paste' }).disabled).toBe(true);
  });
});

describe('CodeInput: Paste button', () => {
  it('fills the code from the clipboard', async () => {
    const { user, onChange } = setup();
    stubClipboard({ text: ' 1234 5678\n' });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(onChange).toHaveBeenLastCalledWith('12345678');
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });

  it('ignores clipboard text that is not a code', async () => {
    const { user, onChange } = setup();
    stubClipboard({ text: 'not a code' });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });

  it('says when the browser blocks the read, until a read works', async () => {
    const { user } = setup();
    stubClipboard({ refuseRead: true });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(screen.getByText(BLOCKED)).toBeTruthy();
    stubClipboard({ text: '12' });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(screen.queryByText(BLOCKED)).toBeNull();
  });
});

describe('isCompleteCode', () => {
  it.each([
    ['12345678', true],
    ['1234567', false],
    ['1234 678', false],
    ['', false],
  ])('%j is complete: %s', (entry, complete) => {
    expect(isCompleteCode(entry)).toBe(complete);
  });
});

describe('CodeInput: controlled value', () => {
  it('shows a value set from outside, such as a cleared code', () => {
    const onChange = vi.fn();
    const { rerender } = render(<CodeInput value="1234" onChange={onChange} disabled={false} />);
    expect(codeBoxValues()).toEqual(['12', '34', '', '']);
    rerender(<CodeInput value="" onChange={onChange} disabled={false} />);
    expect(codeBoxValues()).toEqual(['', '', '', '']);
  });

  it('reads the latest value in its page listeners', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<CodeInput value="1" onChange={onChange} disabled={false} />);
    rerender(<CodeInput value="12" onChange={onChange} disabled={false} />);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: '3' });
    });
    expect(onChange).toHaveBeenLastCalledWith('123');
  });
});
