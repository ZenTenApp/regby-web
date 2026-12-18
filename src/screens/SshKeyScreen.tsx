/**
 * Log in with an encrypted OpenSSH Ed25519 key, in two steps: the key, then
 * its passphrase. The passphrase is the only string asked for and only
 * decrypts the key: the login always opens the zero card (see
 * `sshLoginRequest`), so one key is always the same npub.
 *
 * The key is never shown: Paste reads it from the clipboard (then clears the
 * clipboard) and Upload from a file, into a ref. The passphrase lives only in
 * its DOM node, read at submit time; React state holds just whether it is
 * filled. Both steps stay mounted (the inactive one `hidden`) so the typed
 * passphrase survives going back to the key step.
 */
import type { RegbySigner } from '@regby/sdk/signers';
import { Paperclip } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type RefObject } from 'react';

import { Page, ScreenHeader, ScreenTitle } from '@/components/Layout';
import { MaskedInput } from '@/components/MaskedInput';
import { Spinner } from '@/components/Spinner';
import { ICON_SIZE } from '@/components/icon';
import type { Role } from '@/components/roles';
import { clearClipboard, readClipboard } from '@/lib/clipboard';
import { KEY_ERROR_TEXT, keyErrorCode } from '@/lib/errors';
import {
  cancelSshLogin,
  estimateSshLoginSeconds,
  inspectSshKey,
  loginWithSsh,
  prepareSshLogin,
  ZERO_CARD_LABEL,
} from '@/services/keys/ssh-login';

/** An Ed25519 key file is well under 1 KiB; anything this big is the wrong file. */
const KEY_FILE_MAX_BYTES = 64 * 1024;

/** Below this the estimate is noise; the spinner alone reads as responsive. */
const ESTIMATE_FLOOR_SECONDS = 3;

/** With no key field to paste into, the file is the only other way in. */
const PASTE_BLOCKED_TEXT = 'Clipboard access was blocked. Upload the key file instead.';

/** The labels are fixed, so the user is told which identity the key opens. */
const ZERO_CARD_TEXT = `Logs in as the zero card (Wallet and Card ${ZERO_CARD_LABEL}).`;

/** The key stays readable by the next paste, so the user has to overwrite it. */
const CLIPBOARD_NOT_CLEARED_TEXT = 'Could not clear the clipboard. Copy something else over your key.';

function formatEstimate(seconds: number): string {
  return seconds >= 60 ? `~${Math.ceil(seconds / 60)} min` : `~${Math.round(seconds)}s`;
}

type Step = 'key' | 'passphrase';

interface SshKeyScreenProps {
  role: Role;
  onBack: () => void;
  onSigner: (signer: RegbySigner) => void;
}

/** Forgets the key and empties the passphrase field, on success and on the
 *  way out; the strings themselves cannot be wiped. */
function dropSecrets(pem: RefObject<string>, field: HTMLInputElement | null): void {
  pem.current = '';
  if (field) field.value = '';
}

export function SshKeyScreen({ role, onBack, onSigner }: SshKeyScreenProps) {
  const pemRef = useRef('');
  // Read off the key when it loads, for the unlock's time estimate.
  const roundsRef = useRef(0);
  const passRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('key');
  const [hasPass, setHasPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    prepareSshLogin();
    // Captured now: the ref is detached by the time the cleanup runs.
    const field = passRef.current;
    return () => {
      cancelSshLogin();
      dropSecrets(pemRef, field);
    };
  }, []);

  // A `hidden` or `disabled` field cannot take focus, so focus follows the
  // render that shows the passphrase step or re-enables it after a failed
  // unlock. The key step has no field.
  useEffect(() => {
    if (step === 'passphrase' && !busy) passRef.current?.focus();
  }, [step, busy]);

  const goTo = (next: Step) => {
    setError(null);
    setStep(next);
  };

  /** Checks the key's shape before asking for its passphrase, so a wrong
   *  paste or file fails on the step that can fix it. Returns whether it moved on. */
  const loadPem = (pem: string): boolean => {
    try {
      roundsRef.current = inspectSshKey(pem);
    } catch (err) {
      setError(KEY_ERROR_TEXT[keyErrorCode(err)]);
      return false;
    }
    pemRef.current = pem;
    goTo('passphrase');
    return true;
  };

  const pasteKey = async () => {
    const pasted = await readClipboard();
    if (pasted === null) {
      setError(PASTE_BLOCKED_TEXT);
      return;
    }
    // Left in place, the key would go out with the next paste anywhere else.
    // Cleared even when it fails the check below: it was offered as the key.
    const cleared = await clearClipboard();
    // Set after loadPem's goTo, which clears the error, so it shows on the passphrase step.
    if (loadPem(pasted) && !cleared) setError(CLIPBOARD_NOT_CLEARED_TEXT);
  };

  const loadFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset so picking the same file again still fires `change`.
    event.target.value = '';
    if (!file) return;
    if (file.size > KEY_FILE_MAX_BYTES) {
      setError('That file is too large to be an SSH private key.');
      return;
    }
    file.text().then(loadPem, () => setError('Could not read that file.'));
  };

  const back = () => {
    if (step === 'passphrase') goTo('key');
    else onBack();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!hasPass || busy) return;
    const pem = pemRef.current;
    // Not trimmed: it must decrypt the key as typed.
    const passphrase = passRef.current?.value ?? '';
    setError(null);
    setBusy(true);
    estimateSshLoginSeconds(roundsRef.current).then(
      (seconds) => setEstimate(seconds >= ESTIMATE_FLOOR_SECONDS ? formatEstimate(seconds) : null),
      () => undefined,
    );
    try {
      const signer = await loginWithSsh({ pem, passphrase });
      dropSecrets(pemRef, passRef.current);
      onSigner(signer);
    } catch (err) {
      setError(KEY_ERROR_TEXT[keyErrorCode(err)]);
      setBusy(false);
      setEstimate(null);
    }
  };

  return (
    <Page role={role}>
      <ScreenHeader role={role} onBack={back} backDisabled={busy} />

      {/* Any edit to a field drops the error it may have caused. */}
      <form className="card-fill" onSubmit={(event) => void submit(event)} onInput={() => setError(null)}>
        <div className="card-fill" hidden={step !== 'key'}>
          <ScreenTitle title="Input SSH Key" subtitle="Paste your Ed25519 Private Key" centered />
          {/* Key files usually have no extension, so no `accept` filter. */}
          <input ref={fileRef} type="file" hidden onChange={loadFile} />
          <div className="spacer" />
          <div className="stack">
            <button type="button" className="btn" onClick={() => void pasteKey()}>
              Paste
            </button>
            <p className="divider">or</p>
            <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()}>
              <Paperclip size={ICON_SIZE} />
              Upload
            </button>
          </div>
        </div>

        <div className="card-fill" hidden={step !== 'passphrase'}>
          <ScreenTitle title="Enter Passphrase" subtitle="Enter your SSH Key Passphrase" centered />
          {/* Screen-reader name of the field; the title says it visually. */}
          <label htmlFor="passphrase" className="visually-hidden">
            Passphrase
          </label>
          <MaskedInput
            id="passphrase"
            ref={passRef}
            placeholder="Enter Passphrase..."
            autoComplete="off"
            aria-describedby="zero-card"
            disabled={busy}
            onChange={(event) => setHasPass(event.target.value !== '')}
          />
          <p id="zero-card" className="field-hint">
            {ZERO_CARD_TEXT}
          </p>
          <div className="spacer" />
          <div className="stack">
            <button type="submit" className="btn" disabled={!hasPass || busy}>
              {busy && <Spinner />}
              {busy ? 'Unlocking…' : 'Login'}
            </button>
          </div>
        </div>

        {busy && <p className="note">Decrypting your key{estimate ? `, ${estimate}` : ''}. Keep this tab open.</p>}
        {error && <p className="error">{error}</p>}
      </form>
    </Page>
  );
}
