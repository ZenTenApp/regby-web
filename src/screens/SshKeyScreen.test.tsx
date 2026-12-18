/**
 * @vitest-environment jsdom
 *
 * The SSH login screen, kept in code though the login screen does not offer
 * it. Runs the real key worker in process, so the whole unlock is exercised.
 */
import type { RegbySigner } from '@regby/sdk/signers';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { delay } from '@/lib/delay';
import { KeyError } from '@/lib/errors';
import { keyWorker } from '@/services/worker/client';
import { deferred } from '@/test/async';
import { query, stubClipboard } from '@/test/dom';
import { InProcessWorker, installInProcessKeyWorker } from '@/test/key-worker';
import {
  FIXTURE_PEM as PEM,
  FIXTURE_PEM_PASSPHRASE as PASSPHRASE,
  FIXTURE_ZERO_CARD_PUBKEY as ZERO_CARD_PUBKEY,
  fixture,
} from '@/test/ssh-keys';

import { SshKeyScreen } from './SshKeyScreen';

beforeEach(installInProcessKeyWorker);
afterEach(() => keyWorker.terminate());

function setup() {
  const user = userEvent.setup();
  const handlers = { onBack: vi.fn(), onSigner: vi.fn<(signer: RegbySigner) => void>() };
  const view = render(<SshKeyScreen role="merchant" {...handlers} />);
  return { user, view, ...handlers };
}

const passphraseField = () => screen.getByLabelText<HTMLInputElement>('Passphrase');
const loginButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /Login|Unlocking/ });
const shown = (title: string) => screen.getByText(title).closest('[hidden]') === null;
/** Exactly one step shows at a time. */
const onPassphraseStep = () => {
  const passphrase = shown('Enter Passphrase');
  expect(shown('Input SSH Key')).toBe(!passphrase);
  return passphrase;
};
const form = () => query<HTMLFormElement>('form');
const loginRequests = () =>
  InProcessWorker.created.flatMap((worker) => worker.received).filter((request) => request.kind === 'ssh-login');

const never = <T,>() => new Promise<T>(() => undefined);

/**
 * Answers the worker's requests by kind, in order, so a test holds an unlock or its estimate;
 * past the list, a request never settles. An error entry rejects only when asked for, so it
 * never sits unhandled before the click.
 */
function scriptWorker({
  estimates = [],
  logins = [],
}: {
  estimates?: (Promise<{ seconds: number }> | Error)[];
  logins?: (Promise<{ secretKey: Uint8Array }> | Error)[];
}): void {
  vi.spyOn(keyWorker, 'request').mockImplementation(((kind: string) => {
    if (kind === 'warmup') return Promise.resolve({});
    const next = kind === 'estimate' ? estimates.shift() : logins.shift();
    return next instanceof Error ? Promise.reject(next) : (next ?? never());
  }) as typeof keyWorker.request);
}
const errorText = () => document.querySelector('.error')?.textContent ?? null;
const note = () => document.querySelector('.note')?.textContent ?? null;

async function pasteKey(user: UserEvent, text: string, clear: { refuseWrite?: boolean } = {}) {
  const clipboard = stubClipboard({ text, ...clear });
  await user.click(screen.getByRole('button', { name: 'Paste' }));
  return clipboard;
}

/** The hidden file input behind Upload. */
const fileInput = () => query<HTMLInputElement>('input[type="file"]');

/** Opens the screen on the reference key and submits `passphrase`. */
async function unlock(passphrase: string) {
  const handles = setup();
  await pasteKey(handles.user, PEM);
  await handles.user.type(passphraseField(), passphrase);
  await handles.user.click(loginButton());
  return handles;
}

describe('SshKeyScreen: the key step', () => {
  it('warms the worker on open and tears it down on leave', () => {
    const { view } = setup();
    expect(InProcessWorker.created).toHaveLength(1);
    view.unmount();
    expect(InProcessWorker.created[0]?.terminated).toBe(true);
  });

  it('opens on the key step, the hidden passphrase field unfocused', () => {
    setup();
    expect(onPassphraseStep()).toBe(false);
    expect(document.activeElement).not.toBe(passphraseField());
  });

  it('pastes a key, clears the clipboard behind it, and asks for its passphrase', async () => {
    const { user } = setup();
    expect(onPassphraseStep()).toBe(false);
    const clipboard = await pasteKey(user, PEM);
    expect(clipboard.writeText).toHaveBeenCalledWith('');
    expect(onPassphraseStep()).toBe(true);
    expect(screen.getByText('Logs in as the zero card (Wallet and Card 0000).')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(passphraseField()));
    expect(errorText()).toBeNull();
  });

  it('refuses something that is not a key, and clears it anyway', async () => {
    const { user } = setup();
    const clipboard = await pasteKey(user, 'hello');
    expect(clipboard.writeText).toHaveBeenCalledWith('');
    expect(errorText()).toBe('That does not look like an OpenSSH private key.');
    expect(onPassphraseStep()).toBe(false);
  });

  it('keeps the key error when the clipboard could not be cleared either', async () => {
    const { user } = setup();
    await pasteKey(user, 'hello', { refuseWrite: true });
    expect(errorText()).toBe('That does not look like an OpenSSH private key.');
    expect(onPassphraseStep()).toBe(false);
  });

  it('drops the last error once a good key moves it on', async () => {
    const { user } = setup();
    await pasteKey(user, 'hello');
    expect(errorText()).not.toBeNull();
    await pasteKey(user, PEM);
    expect(onPassphraseStep()).toBe(true);
    expect(errorText()).toBeNull();
  });

  it('tells a cut-short key apart from text that is no key at all', async () => {
    const { user } = setup();
    const lines = PEM.trim().split('\n');
    await pasteKey(user, [...lines.slice(0, 3), lines.at(-1)].join('\n'));
    expect(errorText()).toBe(
      'This is an OpenSSH key, but the text is incomplete or altered. Copy the whole key again - ' +
        'from the first character to the last.',
    );
    expect(onPassphraseStep()).toBe(false);
  });

  it('refuses a key with no passphrase before asking for one', async () => {
    const { user } = setup();
    await pasteKey(user, fixture('unencrypted-ed25519.pem'));
    expect(errorText()).toBe('This key has no passphrase. Only passphrase-protected keys can be imported.');
  });

  it('says when the clipboard could not be cleared, on the passphrase step', async () => {
    const { user } = setup();
    await pasteKey(user, PEM, { refuseWrite: true });
    expect(onPassphraseStep()).toBe(true);
    expect(errorText()).toBe('Could not clear the clipboard. Copy something else over your key.');
  });

  it('points to Upload when the clipboard read is blocked', async () => {
    const { user } = setup();
    stubClipboard({ refuseRead: true });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(errorText()).toBe('Clipboard access was blocked. Upload the key file instead.');
  });

  it('loads a key file', async () => {
    const { user } = setup();
    await user.upload(fileInput(), new File([PEM], 'id_ed25519'));
    await waitFor(() => expect(onPassphraseStep()).toBe(true));
    expect(fileInput().value).toBe('');
  });

  it('refuses a file too large to be a key, without reading it', async () => {
    const { user } = setup();
    const big = new File(['x'], 'big');
    Object.defineProperty(big, 'size', { value: 64 * 1024 + 1 });
    const text = vi.spyOn(big, 'text');
    await user.upload(fileInput(), big);
    expect(errorText()).toBe('That file is too large to be an SSH private key.');
    expect(text).not.toHaveBeenCalled();
  });

  it('reads a file of exactly the limit', async () => {
    const { user } = setup();
    const file = new File([PEM], 'id_ed25519');
    Object.defineProperty(file, 'size', { value: 64 * 1024 });
    await user.upload(fileInput(), file);
    await waitFor(() => expect(onPassphraseStep()).toBe(true));
  });

  it('says when a file cannot be read', async () => {
    const { user } = setup();
    const file = new File([PEM], 'id_ed25519');
    vi.spyOn(file, 'text').mockRejectedValue(new Error('NotReadableError'));
    await user.upload(fileInput(), file);
    await waitFor(() => expect(errorText()).toBe('Could not read that file.'));
  });

  it('ignores a picker closed with no file', () => {
    setup();
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(errorText()).toBeNull();
  });

  it('opens the file picker from Upload', async () => {
    const { user } = setup();
    const click = vi.spyOn(fileInput(), 'click');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(click).toHaveBeenCalledOnce();
  });

  it('goes Back to the role from the key step', async () => {
    const { user, onBack } = setup();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});

describe('SshKeyScreen: the passphrase step', () => {
  it('holds Login until a passphrase is typed', async () => {
    const { user } = setup();
    await pasteKey(user, PEM);
    expect(loginButton().disabled).toBe(true);
    await user.type(passphraseField(), 'x');
    expect(loginButton().disabled).toBe(false);
    await user.clear(passphraseField());
    expect(loginButton().disabled).toBe(true);
  });

  it('unlocks the zero card and forgets the passphrase', async () => {
    const { onSigner } = await unlock(PASSPHRASE);
    await waitFor(() => expect(onSigner).toHaveBeenCalledOnce());
    expect(onSigner.mock.calls[0]?.[0].pubkey).toBe(ZERO_CARD_PUBKEY);
    expect(passphraseField().value).toBe('');
  });

  it('unlocks on Enter too', async () => {
    const { user, onSigner } = setup();
    await pasteKey(user, PEM);
    await user.type(passphraseField(), `${PASSPHRASE}{Enter}`);
    await waitFor(() => expect(onSigner).toHaveBeenCalledOnce());
  });

  it('ignores Enter with no passphrase', async () => {
    const { user, onSigner } = setup();
    await pasteKey(user, PEM);
    await user.type(passphraseField(), '{Enter}');
    await act(() => delay(20));
    expect(onSigner).not.toHaveBeenCalled();
  });

  it('handles the submit itself, never letting the form navigate', async () => {
    const { user } = setup();
    await pasteKey(user, PEM);
    expect(fireEvent.submit(form())).toBe(false);
  });

  it('sends nothing for a submit with no passphrase', async () => {
    const { user } = setup();
    await pasteKey(user, PEM);
    fireEvent.submit(form());
    await act(() => delay(20));
    expect(loginRequests()).toEqual([]);
  });

  it('unlocks once, whatever submits arrive while it runs', async () => {
    const { onSigner } = await unlock(PASSPHRASE);
    fireEvent.submit(form());
    await waitFor(() => expect(onSigner).toHaveBeenCalledOnce());
    expect(loginRequests()).toHaveLength(1);
  });

  it('shows the spinner only while unlocking', async () => {
    const login = deferred<{ secretKey: Uint8Array }>();
    scriptWorker({ logins: [login.promise] });
    const { user } = setup();
    await pasteKey(user, PEM);
    await user.type(passphraseField(), 'wrong');
    expect(loginButton().querySelector('.spinner')).toBeNull();
    await user.click(loginButton());
    expect(loginButton().querySelector('.spinner')).not.toBeNull();
    await act(async () => login.reject(new KeyError('wrong-passphrase', 'checkints')));
    expect(loginButton().textContent).toBe('Login');
    expect(loginButton().querySelector('.spinner')).toBeNull();
  });

  it('drops a failure as soon as the passphrase is edited', async () => {
    scriptWorker({ logins: [new KeyError('wrong-passphrase', 'checkints')] });
    const { user } = await unlock('wrong');
    await waitFor(() => expect(errorText()).not.toBeNull());
    await user.type(passphraseField(), '!');
    expect(errorText()).toBeNull();
  });

  it('drops the last failure when trying again', async () => {
    scriptWorker({ logins: [new KeyError('wrong-passphrase', 'checkints')] });
    const { user } = await unlock('wrong');
    await waitFor(() => expect(errorText()).toBe('Wrong passphrase - could not decrypt the key.'));
    await user.click(loginButton());
    expect(errorText()).toBeNull();
    expect(loginButton().textContent).toBe('Unlocking…');
  });

  it.each([
    [3, 'Decrypting your key, ~3s. Keep this tab open.'],
    [30, 'Decrypting your key, ~30s. Keep this tab open.'],
    [60, 'Decrypting your key, ~1 min. Keep this tab open.'],
    [2.9, 'Decrypting your key. Keep this tab open.'],
  ])('words an estimate of %ss', async (seconds, wording) => {
    const login = deferred<{ secretKey: Uint8Array }>();
    scriptWorker({ estimates: [Promise.resolve({ seconds })], logins: [login.promise] });
    await unlock(PASSPHRASE);
    await waitFor(() => expect(note()).toBe(wording));
    await act(async () => login.reject(new Error('cancelled')));
  });

  it('does not carry an estimate over to the next attempt', async () => {
    const first = deferred<{ secretKey: Uint8Array }>();
    scriptWorker({ estimates: [Promise.resolve({ seconds: 90 })], logins: [first.promise] });
    const { user } = await unlock(PASSPHRASE);
    await waitFor(() => expect(note()).toContain('~2 min'));
    await act(async () => first.reject(new Error('wrong')));
    await user.click(loginButton());
    expect(note()).toBe('Decrypting your key. Keep this tab open.');
  });

  it('carries on without an estimate the worker could not give', async () => {
    const login = deferred<{ secretKey: Uint8Array }>();
    scriptWorker({ estimates: [new Error('no')], logins: [login.promise] });
    await unlock(PASSPHRASE);
    expect(note()).toBe('Decrypting your key. Keep this tab open.');
    await act(async () => login.reject(new Error('cancelled')));
  });

  it('goes Back to the key step, keeping the typed passphrase', async () => {
    const { user, onBack } = setup();
    await pasteKey(user, PEM);
    await user.type(passphraseField(), 'kept');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).not.toHaveBeenCalled();
    expect(onPassphraseStep()).toBe(false);
    expect(passphraseField().value).toBe('kept');
  });

  it("drops the step's error on the way Back", async () => {
    const { user } = setup();
    await pasteKey(user, PEM, { refuseWrite: true });
    expect(errorText()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(errorText()).toBeNull();
  });

  it('empties the passphrase field when the screen goes away', async () => {
    const { user, view } = setup();
    await pasteKey(user, PEM);
    const field = passphraseField();
    await user.type(field, 'secret');
    view.unmount();
    expect(field.value).toBe('');
  });
});
