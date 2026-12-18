/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { deferred } from '@/test/async';
import { fakeExtension, installExtension } from '@/test/nip07';

import { readySigner, useLogin, type LoginState } from './use-login';

const DECLINED = 'Your signer did not log in, so this is a demo key.';

function ready(login: LoginState) {
  if (login.status !== 'ready') throw new Error(`login is ${login.status}`);
  return login;
}

/** Waits for login to settle, then returns where it settled. */
async function readyLogin(result: { current: ReturnType<typeof useLogin> }) {
  await waitFor(() => expect(result.current.login.status).toBe('ready'));
  return ready(result.current.login);
}

describe('useLogin', () => {
  it('settles on a fresh demo key when no extension is installed', async () => {
    const { result } = renderHook(() => useLogin());
    expect(result.current.login.status).toBe('detecting');
    const login = await readyLogin(result);
    expect(login.source).toBe('demo');
    expect(login.notice).toBeNull();
    expect(login.signer.pubkey).toMatch(/^[0-9a-f]{64}$/);
  });

  it("uses the extension's key once the user approves", async () => {
    const approval = deferred<string>();
    const extension = fakeExtension({ getPublicKey: () => approval.promise });
    installExtension(extension.provider);
    const { result } = renderHook(() => useLogin());
    await waitFor(() => expect(result.current.login.status).toBe('prompting'));
    approval.resolve(extension.signer.pubkey);
    const login = await readyLogin(result);
    expect(login.source).toBe('extension');
    expect(login.notice).toBeNull();
    expect(login.signer.pubkey).toBe(extension.signer.pubkey);
  });

  it('prompts the extension once, even under StrictMode', async () => {
    const extension = fakeExtension();
    installExtension(extension.provider);
    const { result } = renderHook(() => useLogin(), { reactStrictMode: true });
    await readyLogin(result);
    expect(extension.getPublicKey).toHaveBeenCalledTimes(1);
  });

  it('falls back to a demo key, with a neutral notice, when the user declines', async () => {
    installExtension(fakeExtension({ getPublicKey: () => Promise.reject(new Error('rejected by Alby 3.2')) }).provider);
    const { result } = renderHook(() => useLogin());
    const login = await readyLogin(result);
    expect(login.source).toBe('demo');
    expect(login.notice).toBe(DECLINED);
  });

  it('says why an unusable extension was passed over', async () => {
    installExtension(fakeExtension({ without: 'both' }).provider);
    const { result } = renderHook(() => useLogin());
    const login = await readyLogin(result);
    expect(login.source).toBe('demo');
    expect(login.notice).toBe('Your signer extension supports neither NIP-44 nor NIP-04 encryption.');
  });

  it('lets the user skip a prompt the extension never settles, and ignores a late answer', async () => {
    const approval = deferred<string>();
    const extension = fakeExtension({ getPublicKey: () => approval.promise });
    installExtension(extension.provider);
    const { result } = renderHook(() => useLogin());
    await waitFor(() => expect(result.current.login.status).toBe('prompting'));

    act(() => result.current.skipExtension());
    const demo = ready(result.current.login);
    expect(demo.source).toBe('demo');
    expect(demo.notice).toBeNull();

    await act(async () => approval.resolve(extension.signer.pubkey));
    expect(result.current.login).toBe(demo);
  });

  it('keeps the first demo key when skip is pressed twice', async () => {
    const { result } = renderHook(() => useLogin());
    const first = await readyLogin(result);
    act(() => result.current.skipExtension());
    expect(result.current.login).toBe(first);
  });
});

describe('readySigner', () => {
  it('is null until login settles', () => {
    expect(readySigner({ status: 'detecting' })).toBeNull();
    expect(readySigner({ status: 'prompting' })).toBeNull();
  });
});
