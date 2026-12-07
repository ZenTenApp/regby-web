/**
 * SSH login orchestration. Key inspection runs on the main thread (base64 and
 * framing, microseconds) so a bad or unencrypted key is refused before any
 * passphrase prompt; the bcrypt unlock runs in the key worker, which is
 * terminated afterwards to drop the cloned PEM and passphrase.
 */
import { parseEncryptedOpenSSHKey } from '@/services/ssh/openssh';
import { keyWorker } from '@/services/worker/client';
import type { KeyWorkerRequestMap } from '@/services/worker/protocol';

import { localSigner, type Signer } from './signer';

/**
 * The card label as it enters BIP39: trimmed, as zentenpay's
 * `normaliseCardLabel`, so the same label opens the same Card there. Empty
 * means no Card. Here, not in `nip06`, so the main bundle skips the wordlist.
 */
export function normalizeCardLabel(raw: string): string {
  return raw.trim();
}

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

/** One typed string opens everything: it decrypts the key, then names the
 *  wallet (`meltify -s`, as typed, since meltify hashes it byte for byte) and
 *  that wallet's Card (normalised). The worker keeps the two labels apart, so
 *  the construction stays the one chat and zentenpay share. Every user's npub
 *  rests on this mapping, so a test pins it. */
export function sshLoginRequest({ pem, passphrase }: SshCredentials): KeyWorkerRequestMap['ssh-login'] {
  return { pem, passphrase, subaccount: passphrase, cardLabel: normalizeCardLabel(passphrase) };
}

export async function loginWithSsh(credentials: SshCredentials): Promise<Signer> {
  try {
    const { secretKey } = await keyWorker.request('ssh-login', sshLoginRequest(credentials));
    return localSigner(secretKey);
  } finally {
    keyWorker.terminate();
  }
}

export function cancelSshLogin(): void {
  keyWorker.terminate();
}
