/**
 * First screen. The identity settles on its own (see `useLogin`) and the
 * broker's key is looked up from its sources; once both are in, the user
 * picks the DM envelope, then a role, which opens that role's first screen. The
 * SSH login (`SshKeyScreen`) is kept in code but not offered here.
 */
import type { Envelope } from '@regby/sdk/client';
import { Gift, Info, Lock } from 'lucide-react';
import { Fragment } from 'react';

import { BrokerId } from '@/components/BrokerId';
import { Page } from '@/components/Layout';
import { Logo } from '@/components/Logo';
import { Segmented } from '@/components/Segmented';
import { Spinner } from '@/components/Spinner';
import { ICON_SIZE, type LabelledIcon } from '@/components/icon';
import { ROLES, ROLE_ORDER, type Role } from '@/components/roles';
import { shortNpub } from '@/lib/npub';
import { readySigner, type LoginState } from '@/lib/use-login';
import type { BrokerKey } from '@regby/sdk/broker-key';
import { REPORT_ROLE_ERRORS } from '@/config/regby';
import { envelopeCipher } from '@/services/regby/client';

const ENVELOPES: Record<Envelope, LabelledIcon> = {
  nip04: { label: 'NIP-04', Icon: Lock },
  nip17: { label: 'NIP-17', Icon: Gift },
};

const ENVELOPE_ORDER: readonly Envelope[] = ['nip04', 'nip17'];

function heading(login: LoginState): string {
  switch (login.status) {
    case 'detecting':
      return 'Looking for a Nostr signer…';
    case 'prompting':
      return 'Approve the login in your signer…';
    case 'ready':
      return login.source === 'extension' ? `Signed in as ${shortNpub(login.signer.pubkey)}` : 'Select DEMO mode';
  }
}

interface LoginScreenProps {
  login: LoginState;
  /** The envelope requests will travel in: the picked one, unless the signer lacks it. */
  envelope: Envelope;
  onEnvelope: (envelope: Envelope) => void;
  onRole: (role: Role) => void;
  onSkipExtension: () => void;
  /** The broker's key, as its sources agreed on it; the roles wait for it. */
  broker: BrokerKey;
}

export function LoginScreen({ login, envelope, onEnvelope, onRole, onSkipExtension, broker }: LoginScreenProps) {
  const signer = readySigner(login);
  const rolesOpen = signer !== null && broker.status === 'resolved';

  return (
    <Page footerInCard>
      <div className="brand">
        <Logo />
      </div>
      <p className="tagline">Simple Nostr Pairing Communications Protocol</p>

      <Segmented
        ariaLabel="Encryption"
        order={ENVELOPE_ORDER}
        options={ENVELOPES}
        value={envelope}
        onChange={onEnvelope}
        isDisabled={(option) => signer !== null && envelopeCipher(signer, option) === null}
      />
      <p className="segmented-hint">
        <Info size={ICON_SIZE} />
        NIP-04 is secured by private relays, privileged mode and auth.
      </p>

      <p className="login-heading" aria-live="polite">
        {signer === null && <Spinner />}
        {heading(login)}
      </p>

      <div className="stack">
        {ROLE_ORDER.map((role, index) => {
          const { label, Icon } = ROLES[role];
          return (
            <Fragment key={role}>
              {index > 0 && <p className="divider">or</p>}
              <button type="button" className="btn role-pick" disabled={!rolesOpen} onClick={() => onRole(role)}>
                <Icon />
                {label} Role
              </button>
            </Fragment>
          );
        })}
      </div>

      {login.status === 'prompting' && (
        <button type="button" className="link-button" onClick={onSkipExtension}>
          Use a demo key instead
        </button>
      )}
      {login.status === 'ready' && login.notice !== null && <p className="note">{login.notice}</p>}
      <div className="spacer" />
      <BrokerId broker={broker} />
      <p className="report-notice">
        {REPORT_ROLE_ERRORS ? 'Errors' : 'Broker key problems'} are reported to ReGBY, without your npub.
      </p>
    </Page>
  );
}
