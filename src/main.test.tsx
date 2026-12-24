/** @vitest-environment jsdom */
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  document.body.innerHTML = '';
  vi.resetModules();
});

describe('main', () => {
  it('renders the app into #root, keyboard reveal armed', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const viewport = { height: 800, scale: 1, addEventListener: vi.fn() };
    vi.stubGlobal('visualViewport', viewport);
    await import('./main');
    expect(viewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(await screen.findByText('Simple Pairing for Messaging')).toBeTruthy();
    // Login keeps polling for a late extension after the first render: wait
    // until it settles on a demo key, or the poll outlives this file's
    // environment and reads a torn-down `window`.
    expect(await screen.findByText('Select DEMO mode', undefined, { timeout: 5_000 })).toBeTruthy();
  });

  it('refuses to start without #root', async () => {
    await expect(import('./main')).rejects.toThrow('Missing #root');
  });
});
