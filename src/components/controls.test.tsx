/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Gift, Lock } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import type { LabelledIcon } from './icon';
import { Segmented } from './Segmented';
import { Switch } from './Switch';

type Option = 'a' | 'b' | 'c';
const OPTIONS: Record<Option, LabelledIcon> = {
  a: { label: 'Alpha', Icon: Lock },
  b: { label: 'Beta', Icon: Gift },
  c: { label: 'Gamma', Icon: Lock },
};

describe('Segmented', () => {
  it('is a named radio group in the given order, the value checked', () => {
    render(<Segmented ariaLabel="Pick" order={['b', 'a', 'c']} options={OPTIONS} value="a" onChange={vi.fn()} />);
    const group = screen.getByRole('radiogroup', { name: 'Pick' });
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.textContent)).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(group.style.getPropertyValue('--count')).toBe('3');
    expect(group.style.getPropertyValue('--thumb')).toBe('1');
  });

  it('reports a pick', async () => {
    const onChange = vi.fn();
    render(<Segmented ariaLabel="Pick" order={['a', 'b']} options={OPTIONS} value="a" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Beta' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('shows a disabled option that cannot be picked', async () => {
    const onChange = vi.fn();
    render(
      <Segmented
        ariaLabel="Pick"
        order={['a', 'b']}
        options={OPTIONS}
        value="a"
        onChange={onChange}
        isDisabled={(option) => option === 'b'}
      />,
    );
    const beta = screen.getByRole<HTMLButtonElement>('radio', { name: 'Beta' });
    expect(beta.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('radio', { name: 'Alpha' }).disabled).toBe(false);
    await userEvent.click(beta);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Switch', () => {
  it('is a labelled switch reporting its new state', async () => {
    const onChange = vi.fn();
    render(<Switch label="QR" checked onChange={onChange} />);
    const toggle = screen.getByRole<HTMLInputElement>('switch', { name: 'QR' });
    expect(toggle.checked).toBe(true);
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('can be shown fixed, with no handler', () => {
    render(<Switch label="ReGBY" checked disabled />);
    const toggle = screen.getByRole<HTMLInputElement>('switch', { name: 'ReGBY' });
    expect(toggle.disabled).toBe(true);
    expect(() => fireEvent.click(toggle)).not.toThrow();
  });
});

describe('MaskedInput', () => {
  /** The component as loaded in a browser with or without `-webkit-text-security`, or with no `CSS` at all (null). */
  async function load(canMask: boolean | null) {
    vi.stubGlobal(
      'CSS',
      canMask === null
        ? undefined
        : {
            supports: (property: string, value: string) =>
              canMask && property === '-webkit-text-security' && value === 'disc',
          },
    );
    vi.resetModules();
    return (await import('./MaskedInput')).MaskedInput;
  }

  it('masks with CSS over a text field where the browser can', async () => {
    const MaskedInput = await load(true);
    render(<MaskedInput aria-label="Secret" className="extra" />);
    const field = screen.getByLabelText<HTMLInputElement>('Secret');
    expect(field.type).toBe('text');
    expect(field.className).toBe('input mask-chars extra');
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(field.className).toBe('input extra');
    expect(screen.getByRole('button', { name: 'Hide' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('falls back to a password field where it cannot', async () => {
    const MaskedInput = await load(false);
    render(<MaskedInput aria-label="Secret" />);
    const field = screen.getByLabelText<HTMLInputElement>('Secret');
    expect(field.type).toBe('password');
    expect(field.className).toBe('input');
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(field.type).toBe('text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(field.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Show' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the typed value across reveal, on the same node', async () => {
    const MaskedInput = await load(true);
    render(<MaskedInput aria-label="Secret" />);
    const field = screen.getByLabelText<HTMLInputElement>('Secret');
    await userEvent.type(field, 'hunter2');
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByLabelText('Secret')).toBe(field);
    expect(field.value).toBe('hunter2');
  });

  it('never lets a caller turn spellcheck or autocorrect back on', async () => {
    const MaskedInput = await load(true);
    render(<MaskedInput aria-label="Secret" spellCheck autoCorrect="on" autoCapitalize="on" />);
    const field = screen.getByLabelText('Secret');
    expect(field.getAttribute('spellcheck')).toBe('false');
    expect(field.getAttribute('autocorrect')).toBe('off');
    expect(field.getAttribute('autocapitalize')).toBe('off');
  });

  it('keeps focus in the field when the eye is pressed', async () => {
    const MaskedInput = await load(true);
    render(<MaskedInput aria-label="Secret" />);
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Show' }))).toBe(false);
  });

  it('masks nothing where CSS is missing altogether', async () => {
    const MaskedInput = await load(null);
    render(<MaskedInput aria-label="Secret" />);
    expect(screen.getByLabelText<HTMLInputElement>('Secret').type).toBe('password');
  });
});
