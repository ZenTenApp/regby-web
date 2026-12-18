/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revealFieldAboveKeyboard } from './viewport';

/** The visual viewport a phone keyboard or a pinch shrinks. */
class FakeViewport extends EventTarget {
  height = 800;
  scale = 1;

  resize(height: number, scale = 1): void {
    this.height = height;
    this.scale = scale;
    this.dispatchEvent(new Event('resize'));
  }
}

let viewport: FakeViewport;
let scrolls: { element: Element; options: ScrollIntoViewOptions | boolean | undefined }[];

beforeEach(() => {
  viewport = new FakeViewport();
  vi.stubGlobal('visualViewport', viewport);
  scrolls = [];
  // jsdom does no layout, so it has no scrollIntoView of its own.
  Element.prototype.scrollIntoView = function (this: Element, options?: ScrollIntoViewOptions | boolean) {
    scrolls.push({ element: this, options });
  };
  document.body.innerHTML = `
    <input id="plain" />
    <input id="readonly" readonly />
    <div id="block" data-keyboard-reveal><input id="inside" /></div>
    <button id="button">Go</button>`;
  revealFieldAboveKeyboard();
});

const focus = (id: string) => document.getElementById(id)?.focus();

describe('revealFieldAboveKeyboard', () => {
  it('scrolls a focused field to the top when the keyboard opens', () => {
    focus('plain');
    viewport.resize(400);
    expect(scrolls).toEqual([{ element: document.getElementById('plain'), options: { block: 'start' } }]);
  });

  it('shows the whole reveal block, its foot at the bottom', () => {
    focus('inside');
    viewport.resize(400);
    expect(scrolls).toEqual([{ element: document.getElementById('block'), options: { block: 'end' } }]);
  });

  it('ignores the viewport growing back when the keyboard closes', () => {
    focus('plain');
    viewport.resize(400);
    viewport.resize(800);
    expect(scrolls).toHaveLength(1);
  });

  it('does not mistake pinch zoom for a keyboard', () => {
    focus('plain');
    viewport.resize(400, 2);
    expect(scrolls).toEqual([]);
  });

  it('leaves the page alone when no editable field has focus', () => {
    focus('button');
    viewport.resize(400);
    focus('readonly');
    viewport.resize(300);
    expect(scrolls).toEqual([]);
  });

  it('does nothing in a browser without a visual viewport', () => {
    vi.stubGlobal('visualViewport', undefined);
    expect(() => revealFieldAboveKeyboard()).not.toThrow();
  });
});
