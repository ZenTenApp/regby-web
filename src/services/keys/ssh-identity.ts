/**
 * The SSH key to Nostr key construction the key worker runs, kept out of the
 * worker module so tests reach it without a worker scope. Imported only by
 * the worker, so bcrypt and the BIP39 wordlist stay out of the main bundle.
 */
import { wipe } from '@/lib/bytes';
import { convertOpenSSHEd25519 } from '@/services/ssh';
import type { KeyWorkerRequestMap } from '@/services/worker/protocol';

import { nostrKeyFromSshSeed } from './nip06';
import { deriveSubaccountSeed } from './subaccount';

/** Empty `subaccount` means the key itself, as in chat; empty `cardLabel`
 *  means the wallet itself, no Card. Takes the request whole: the two labels
 *  are both strings, and swapped they open another identity without error. */
export function sshSecretKey({ pem, passphrase, subaccount, cardLabel }: KeyWorkerRequestMap['ssh-login']): Uint8Array {
  const seed = convertOpenSSHEd25519(pem, passphrase);
  let root = seed;
  try {
    if (subaccount !== '') root = deriveSubaccountSeed(seed, subaccount);
    return nostrKeyFromSshSeed(root, cardLabel);
  } finally {
    wipe(seed, root);
  }
}
