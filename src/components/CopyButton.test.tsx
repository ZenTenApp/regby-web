/** @vitest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { stubClipboard } from '@/test/dom';

import { CopyButton } from './CopyButton';

/** Clicks and lets the clipboard write settle. */
async function click(button: HTMLElement): Promise<void> {
  fireEvent.click(button);
  await act(async () => undefined);
}

describe('CopyButton', () => {
  it('copies the text verbatim', async () => {
    const clipboard = stubClipboard();
    render(<CopyButton variant="button" text={'  two\nlines  '} label="Content" />);
    await click(screen.getByRole('button', { name: 'Copy Content' }));
    expect(clipboard.writeText).toHaveBeenCalledWith('  two\nlines  ');
  });

  it('confirms in place for two seconds, then offers to copy again', async () => {
    vi.useFakeTimers();
    stubClipboard();
    render(<CopyButton variant="button" text="x" label="Content" />);
    await click(screen.getByRole('button', { name: 'Copy Content' }));
    const button = screen.getByRole('button', { name: 'Copied' });
    expect(button.dataset.state).toBe('copied');
    act(() => vi.advanceTimersByTime(1_999));
    expect(screen.getByRole('button', { name: 'Copied' })).toBe(button);
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('button', { name: 'Copy Content' }).dataset.state).toBe('idle');
  });

  it('says when the browser refuses the copy', async () => {
    stubClipboard({ refuseWrite: true });
    render(<CopyButton variant="button" text="x" label="Content" />);
    await click(screen.getByRole('button', { name: 'Copy Content' }));
    expect(screen.getByRole('button', { name: 'Copy failed' }).dataset.state).toBe('failed');
  });

  it('names what an icon button copies, and its outcome', async () => {
    stubClipboard();
    render(<CopyButton variant="icon" text="12345678" label="code" />);
    const button = screen.getByRole('button', { name: 'Copy code' });
    expect(button.className).toBe('icon-button');
    expect(button.textContent).toBe('');
    await click(button);
    expect(screen.getByRole('button', { name: 'code: Copied' })).toBe(button);
  });

  it('names a failed icon copy', async () => {
    stubClipboard({ refuseWrite: true });
    render(<CopyButton variant="icon" text="x" label="merchant npub" />);
    await click(screen.getByRole('button', { name: 'Copy merchant npub' }));
    expect(screen.getByRole('button', { name: 'merchant npub: Copy failed' })).toBeTruthy();
  });

  it('restarts the two seconds on a second copy', async () => {
    vi.useFakeTimers();
    stubClipboard();
    render(<CopyButton variant="button" text="x" label="Content" />);
    await click(screen.getByRole('button', { name: 'Copy Content' }));
    act(() => vi.advanceTimersByTime(1_500));
    stubClipboard({ refuseWrite: true });
    await click(screen.getByRole('button', { name: 'Copied' }));
    act(() => vi.advanceTimersByTime(1_500));
    expect(screen.getByRole('button', { name: 'Copy failed' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('button', { name: 'Copy Content' })).toBeTruthy();
  });
});
