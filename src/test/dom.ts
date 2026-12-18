/** Browser stand-ins and queries for rendering tests in jsdom. */
import { screen } from '@testing-library/react';
import { vi, type Mock } from 'vitest';

export interface ClipboardStub {
  readText: Mock<() => Promise<string>>;
  writeText: Mock<(text: string) => Promise<void>>;
}

/**
 * Puts a clipboard on `navigator`, replacing user-event's own, so a test sets
 * what a read returns or that the browser refuses it. Call it after
 * `userEvent.setup()`, which installs its stub.
 */
export function stubClipboard({
  text = '',
  refuseRead = false,
  refuseWrite = false,
}: { text?: string; refuseRead?: boolean; refuseWrite?: boolean } = {}): ClipboardStub {
  const refused = () => Promise.reject(new DOMException('Clipboard access denied', 'NotAllowedError'));
  const clipboard: ClipboardStub = {
    readText: vi.fn(() => (refuseRead ? refused() : Promise.resolve(text))),
    writeText: vi.fn(() => (refuseWrite ? refused() : Promise.resolve())),
  };
  Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true, writable: true });
  return clipboard;
}

/** The element `selector` matches, for markup with no role to query by; throws when there is none. */
export function query<E extends Element = HTMLElement>(selector: string): E {
  const element = document.querySelector<E>(selector);
  if (element === null) throw new Error(`Nothing matches ${selector}`);
  return element;
}

/** The `n`th code box (1 to 4), by the digits its label names. */
export const codeBox = (n: number) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: `Code digits ${n * 2 - 1} to ${n * 2}` });

/** What each code box shows, in order. */
export const codeBoxValues = () => [1, 2, 3, 4].map((n) => codeBox(n).value);
