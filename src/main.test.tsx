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
    expect(await screen.findByText('Simple Nostr Pairing Communications Protocol')).toBeTruthy();
  });

  it('refuses to start without #root', async () => {
    await expect(import('./main')).rejects.toThrow('Missing #root');
  });
});
