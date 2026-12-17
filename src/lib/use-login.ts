/**
 * The page's one identity, settled without a login form: a NIP-07 extension's
 * key when one is installed and the user approves it, a fresh demo key
 * otherwise. It lasts as long as the page, so going Back to the role choice
 * never asks the extension again.
 */
import { generateLocalSigner, type RegbySigner } from '@regby/sdk/signers';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ExtensionError, detectExtension, extensionSigner } from '@/services/keys/signer';

interface Identity {
  signer: RegbySigner;
  source: 'extension' | 'demo';
  /** Why an installed extension was passed over for a demo key. */
  notice: string | null;
}

export type LoginState =
  /** Waiting out a late extension injection. */
  | { status: 'detecting' }
  /** The extension's own prompt is open. */
  | { status: 'prompting' }
  | ({ status: 'ready' } & Identity);

/** The settled identity's signer, or null while login is still settling. */
export function readySigner(login: LoginState): RegbySigner | null {
  return login.status === 'ready' ? login.signer : null;
}

/** An extension's refusal wording varies by extension, so it is not shown. */
const DECLINED_TEXT = 'Your signer did not log in, so this is a demo key.';

const demo = (notice: string | null): Identity => ({ signer: generateLocalSigner(), source: 'demo', notice });

export function useLogin() {
  const [login, setLogin] = useState<LoginState>({ status: 'detecting' });
  // StrictMode runs the effect twice, and the extension must prompt once.
  const started = useRef(false);
  // An extension answer that comes after "use a demo key" must not replace it.
  const settled = useRef(false);

  // A factory, so an answer that loses the race never generates a key.
  const settle = useCallback((make: () => Identity) => {
    if (settled.current) return;
    settled.current = true;
    setLogin({ status: 'ready', ...make() });
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (!(await detectExtension())) {
        settle(() => demo(null));
        return;
      }
      setLogin({ status: 'prompting' });
      try {
        const signer = await extensionSigner();
        settle(() => ({ signer, source: 'extension', notice: null }));
      } catch (err) {
        settle(() => demo(err instanceof ExtensionError ? err.message : DECLINED_TEXT));
      }
    })();
  }, [settle]);

  /** Some extensions never settle a prompt the user closes; this is the way out. */
  const skipExtension = useCallback(() => settle(() => demo(null)), [settle]);

  return { login, skipExtension };
}
