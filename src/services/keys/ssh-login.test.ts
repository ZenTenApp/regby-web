/**
 * The SSH login from the page's side: the key is inspected on this thread,
 * unlocked in the worker, and the worker torn down after either outcome.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyWorker } from '@/services/worker/client';
import { InProcessWorker, installInProcessKeyWorker } from '@/test/key-worker';
import {
  FIXTURE_PEM as PEM,
  FIXTURE_PEM_PASSPHRASE as PASSPHRASE,
  FIXTURE_ROUNDS,
  FIXTURE_ZERO_CARD_PUBKEY,
  fixture,
  keyError,
} from '@/test/ssh-keys';

import {
  ZERO_CARD_LABEL,
  cancelSshLogin,
  estimateSshLoginSeconds,
  inspectSshKey,
  loginWithSsh,
  prepareSshLogin,
  sshLoginRequest,
} from './ssh-login';

beforeEach(installInProcessKeyWorker);
afterEach(() => keyWorker.terminate());

const lastWorker = () => InProcessWorker.created.at(-1);

describe('inspectSshKey', () => {
  it("reads the key's bcrypt rounds without a passphrase", () => {
    expect(inspectSshKey(PEM)).toBe(FIXTURE_ROUNDS);
    expect(InProcessWorker.created).toHaveLength(0);
  });

  it('refuses an unencrypted key up front', () => {
    expect(() => inspectSshKey(fixture('unencrypted-ed25519.pem'))).toThrow(keyError('unencrypted-key'));
  });
});

describe('sshLoginRequest', () => {
  it('opens the zero card: 0000 as both labels', () => {
    expect(ZERO_CARD_LABEL).toBe('0000');
    expect(sshLoginRequest({ pem: PEM, passphrase: PASSPHRASE })).toEqual({
      pem: PEM,
      passphrase: PASSPHRASE,
      subaccount: '0000',
      cardLabel: '0000',
    });
  });
});

describe('loginWithSsh', () => {
  it('signs as the zero card and tears the worker down', async () => {
    const signer = await loginWithSsh({ pem: PEM, passphrase: PASSPHRASE });
    expect(signer.pubkey).toBe(FIXTURE_ZERO_CARD_PUBKEY);
    expect(signer.nip04).not.toBeNull();
    expect(signer.nip44).not.toBeNull();
    expect(lastWorker()?.terminated).toBe(true);
  });

  it('sends the worker the zero card request', async () => {
    await loginWithSsh({ pem: PEM, passphrase: PASSPHRASE });
    expect(lastWorker()?.received).toEqual([{ id: expect.any(Number), kind: 'ssh-login', ...sshLoginRequest({ pem: PEM, passphrase: PASSPHRASE }) }]);
  });

  it('reports a wrong passphrase and still tears the worker down', async () => {
    await expect(loginWithSsh({ pem: PEM, passphrase: 'nope' })).rejects.toThrow(keyError('wrong-passphrase'));
    expect(lastWorker()?.terminated).toBe(true);
  });

  it('is cancelled by cancelSshLogin', async () => {
    const login = loginWithSsh({ pem: PEM, passphrase: PASSPHRASE });
    cancelSshLogin();
    await expect(login).rejects.toThrow(keyError('internal'));
  });
});

describe('prepareSshLogin and estimateSshLoginSeconds', () => {
  it('warm the worker, then time bcrypt on it', async () => {
    prepareSshLogin();
    expect(InProcessWorker.created).toHaveLength(1);
    expect(await estimateSshLoginSeconds(FIXTURE_ROUNDS)).toBeGreaterThan(0);
    expect(InProcessWorker.created).toHaveLength(1);
    expect(lastWorker()?.received.map((request) => request.kind)).toEqual(['warmup', 'estimate']);
  });
});
