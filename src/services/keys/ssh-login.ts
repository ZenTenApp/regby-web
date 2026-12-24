/**
 * SSH login orchestration. Key inspection runs on the main thread (base64 and
 * framing, microseconds) so a bad or unencrypted key is refused before any
 * passphrase prompt; the bcrypt unlock runs in the key worker, which is
 * terminated afterwards to drop the cloned PEM and passphrase.
 */
import { localSigner, type RegbySigner } from '@regby/sdk/signers';

import { wipe } from '@/lib/bytes';
import { parseEncryptedOpenSSHKey } from '@/services/ssh/openssh';
import { keyWorker } from '@/services/worker/client';
import type { KeyWorkerRequestMap } from '@/services/worker/protocol';

/**
 * The zero card's label, used as both the wallet (`meltify -s 0000`) and that
 * wallet's Card, so the passphrase only decrypts the key and there is no
 * label to type. The passphrase step shows it.
 */
export const ZERO_CARD_LABEL = '0000';

/** bcrypt rounds of a pasted key, or a `KeyError`. */
export function inspectSshKey(pem: string): number {
  return parseEncryptedOpenSSHKey(pem).kdfRounds;
}

export function prepareSshLogin(): void {
  keyWorker.warmup();
}

export function estimateSshLoginSeconds(rounds: number): Promise<number> {
  return keyWorker.request('estimate', { rounds }).then((result) => result.seconds);
}

interface SshCredentials {
  pem: string;
  passphrase: string;
}

/** One value, two labels: the worker applies them as separate steps
 *  (`meltify -s`, then the BIP39 passphrase), the construction chat and
 *  zentenpay share. Every user's npub rests on this mapping, so a test pins
 *  it. */
export function sshLoginRequest({ pem, passphrase }: SshCredentials): KeyWorkerRequestMap['ssh-login'] {
  return { pem, passphrase, subaccount: ZERO_CARD_LABEL, cardLabel: ZERO_CARD_LABEL };
}

export async function loginWithSsh(credentials: SshCredentials): Promise<RegbySigner> {
  try {
    const { secretKey } = await keyWorker.request('ssh-login', sshLoginRequest(credentials));
    try {
      return localSigner(secretKey);
    } finally {
      // The signer keeps its own copy; this one came over postMessage.
      wipe(secretKey);
    }
  } finally {
    keyWorker.terminate();
  }
}

export function cancelSshLogin(): void {
  keyWorker.terminate();
}
