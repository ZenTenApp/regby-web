import { describe, expect, it, vi } from 'vitest';

import { CLIPBOARD_BLOCKED_TEXT, clearClipboard, readClipboard } from './clipboard';

/** A bare `navigator` with just `clipboard`: this file runs in Node, with no DOM. */
function stubNavigatorClipboard(clipboard: Partial<Clipboard>): void {
  vi.stubGlobal('navigator', { clipboard });
}

describe('readClipboard', () => {
  it("returns the clipboard's text", async () => {
    stubNavigatorClipboard({ readText: () => Promise.resolve('12345678') });
    expect(await readClipboard()).toBe('12345678');
  });

  it('is null when the browser refuses the read', async () => {
    stubNavigatorClipboard({ readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) });
    expect(await readClipboard()).toBeNull();
  });

  it('is null where there is no clipboard API (insecure origin)', async () => {
    vi.stubGlobal('navigator', {});
    expect(await readClipboard()).toBeNull();
  });
});

describe('CLIPBOARD_BLOCKED_TEXT', () => {
  it('points to the field when the browser refuses a read', () => {
    expect(CLIPBOARD_BLOCKED_TEXT).toBe('Clipboard access was blocked. Paste into the field instead.');
  });
});

describe('clearClipboard', () => {
  it('overwrites the clipboard with nothing', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubNavigatorClipboard({ writeText });
    expect(await clearClipboard()).toBe(true);
    expect(writeText).toHaveBeenCalledWith('');
  });

  it('is false when the browser refuses the write', async () => {
    stubNavigatorClipboard({ writeText: () => Promise.reject(new Error('denied')) });
    expect(await clearClipboard()).toBe(false);
  });
});
