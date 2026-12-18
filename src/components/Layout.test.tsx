/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { query } from '@/test/dom';

import { Alert } from './Alert';
import { ContentPanel } from './ContentPanel';
import { Page, ScreenHeader, ScreenTitle } from './Layout';
import { Logo } from './Logo';

describe('Page', () => {
  it('hangs the footer below the card by default', () => {
    render(<Page role="merchant">body</Page>);
    const card = query('.card');
    expect(card.dataset.role).toBe('merchant');
    expect(card.dataset.footerInCard).toBe('false');
    expect(card.querySelector('footer')).toBeNull();
    expect(screen.getByRole('contentinfo').textContent).toMatch(/^© 2026 ReGBY by ZenTen · Open Source \(MIT\) · v\d/);
  });

  it('closes the card with the footer on login', () => {
    render(<Page footerInCard>body</Page>);
    const card = query('.card');
    expect(card.dataset.role).toBeUndefined();
    expect(card.dataset.footerInCard).toBe('true');
    expect(card.querySelector('footer')).not.toBeNull();
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  });
});

describe('ScreenHeader', () => {
  it('shows the role and goes Back', async () => {
    const onBack = vi.fn();
    render(<ScreenHeader role="customer" onBack={onBack} />);
    expect(document.querySelector('.role-badge')?.textContent).toBe('Customer');
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('holds Back while work it would abandon runs', async () => {
    const onBack = vi.fn();
    render(<ScreenHeader role="merchant" onBack={onBack} backDisabled />);
    const back = screen.getByRole<HTMLButtonElement>('button', { name: 'Back' });
    expect(back.disabled).toBe(true);
    await userEvent.click(back);
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe('ScreenTitle', () => {
  it('titles the screen, left-aligned by default', () => {
    render(<ScreenTitle title="Enter Passphrase" subtitle="Your SSH key's" />);
    expect(screen.getByRole('heading', { name: 'Enter Passphrase' }).className).toBe('title');
    expect(screen.getByText("Your SSH key's").className).toBe('subtitle');
  });

  it('centres on request', () => {
    render(<ScreenTitle title="T" subtitle="S" centered />);
    expect(screen.getByRole('heading', { name: 'T' }).className).toBe('title centered');
    expect(screen.getByText('S').className).toBe('subtitle centered');
  });
});

describe('Logo', () => {
  it('links back to regby.org in a new tab, without handing it this page', () => {
    render(<Logo />);
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: 'ReGBY' });
    expect(link.href).toBe('https://regby.org/');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(screen.getByRole('heading', { level: 1 }).contains(link)).toBe(true);
  });
});

describe('Alert', () => {
  it('is announced, titled and boxed', () => {
    render(<Alert title="Text mismatch">Do not rely on this.</Alert>);
    const alert = screen.getByRole('alert');
    expect(alert.querySelector('.alert-title')?.textContent).toBe('Text mismatch');
    expect(alert.querySelector('.alert-body')?.textContent).toBe('Do not rely on this.');
  });
});

describe('ContentPanel', () => {
  it('lays head, body and foot out in order, empty strips kept', () => {
    render(<ContentPanel>text</ContentPanel>);
    const panel = query('.content-panel');
    expect([...panel.children].map((child) => [child.className, child.textContent])).toEqual([
      ['content-panel-head', ''],
      ['content-panel-body', 'text'],
      ['content-panel-foot', ''],
    ]);
  });
});
