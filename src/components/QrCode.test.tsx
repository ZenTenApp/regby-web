/** @vitest-environment jsdom */
import { act, render, screen } from '@testing-library/react';
import QRCode from 'qrcode';
import { describe, expect, it, vi } from 'vitest';

import { deferred } from '@/test/async';

import { QrCode } from './QrCode';

/** Renders "old", then "new" while old's drawing is still out; settle `slow` to finish it late. */
function renderSuperseded() {
  const slow = deferred<string>();
  vi.spyOn(QRCode, 'toDataURL')
    .mockImplementationOnce(() => slow.promise)
    .mockImplementationOnce(() => Promise.resolve('data:image/png;base64,NEW'));
  const { rerender } = render(<QrCode value="old" label="QR" />);
  rerender(<QrCode value="new" label="QR" />);
  return slow;
}

describe('QrCode', () => {
  it('renders the text as a QR image, locally', async () => {
    render(<QrCode value="https://regby.org" label="QR code of the shared text" />);
    const image = await screen.findByRole<HTMLImageElement>('img', { name: 'QR code of the shared text' });
    expect(image.src).toMatch(/^data:image\/png;base64,/);
  });

  it('encodes with low error correction, no margin, the ink colour', async () => {
    const toDataURL = vi.spyOn(QRCode, 'toDataURL');
    render(<QrCode value="hello" label="QR" />);
    await screen.findByRole('img', { name: 'QR' });
    expect(toDataURL).toHaveBeenCalledWith('hello', {
      margin: 0,
      width: 528,
      errorCorrectionLevel: 'L',
      color: { dark: '#2e2e34' },
    });
  });

  it('holds an empty frame while the image is drawn', () => {
    render(<QrCode value="hello" label="QR" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('div.qr')).not.toBeNull();
  });

  it.each(['', '   ', '\n\t'])('shows the empty placeholder for blank text %j', (value) => {
    const toDataURL = vi.spyOn(QRCode, 'toDataURL');
    render(<QrCode value={value} label="QR" />);
    expect(screen.getByRole('img', { name: 'No text shared' }).className).toBe('qr qr-empty');
    expect(toDataURL).not.toHaveBeenCalled();
  });

  it('says when the text is too long for a QR', async () => {
    render(<QrCode value={'x'.repeat(5_000)} label="QR" />);
    expect(await screen.findByText('Too long for a QR. Share the code below instead.')).toBeTruthy();
  });

  it('drops a drawing that finishes after the text changed', async () => {
    const slow = renderSuperseded();
    const image = await screen.findByRole<HTMLImageElement>('img', { name: 'QR' });
    await act(async () => slow.resolve('data:image/png;base64,OLD'));
    expect(image.getAttribute('src')).toBe('data:image/png;base64,NEW');
  });

  it('drops a failure that comes after the text changed', async () => {
    const slow = renderSuperseded();
    await screen.findByRole('img', { name: 'QR' });
    await act(async () => slow.reject(new Error('too big')));
    expect(screen.queryByText(/Too long/)).toBeNull();
  });
});
