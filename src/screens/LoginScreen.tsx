/**
 * First screen. The identity settles on its own (see `useLogin`) and the
 * broker's key is looked up from its sources; once both are in, the user
 * picks the DM envelope, then a role, which opens that role's first screen.
 * A key that cannot be trusted puts `BrokerDownDialog` over the card. The
 * SSH login (`SshKeyScreen`) is kept in code but not offered here.
 */
import type { Envelope } from '@regby/sdk/client';
import { CircleAlert, Gift, Lock } from 'lucide-react';
import { Fragment } from 'react';

import { BrokerDownDialog } from '@/components/BrokerDownDialog';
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
import { envelopeCipher } from '@/services/regby/client';

interface EnvelopeOption extends LabelledIcon {
  /** What the DM relays learn from a request in this envelope: under NIP-04
   *  the `regby_code` tag and the sender travel in clear, so the line must
   *  never read as a privacy promise for it. */
  hint: string;
}

const ENVELOPES: Record<Envelope, EnvelopeOption> = {
  nip04: { label: 'NIP-04', Icon: Lock, hint: 'NIP-04: relay operators can see the code and who sent it.' },
  nip17: { label: 'NIP-17', Icon: Gift, hint: 'NIP-17: relay operators see neither the code nor who sent it.' },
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
  /** Reloads the page, to ask the broker's sources again. */
  onRefresh: () => void;
}

export function LoginScreen({ login, envelope, onEnvelope, onRole, onSkipExtension, broker, onRefresh }: LoginScreenProps) {
  const signer = readySigner(login);
  const rolesOpen = signer !== null && broker.status === 'resolved';
  const dialogOpen = broker.status === 'mismatch' || broker.status === 'failed';

  return (
    <Page footerInCard>
      {/* `display: contents`, so the card's column layout still reaches every
          child, while the dialog keeps everything under it out of reach. */}
      <div className="contents" inert={dialogOpen}>
        <div className="brand">
          <Logo />
        </div>
        <p className="tagline">Simple Pairing for Messaging</p>

        <Segmented
          ariaLabel="Encryption"
          order={ENVELOPE_ORDER}
          options={ENVELOPES}
          value={envelope}
          onChange={onEnvelope}
          isDisabled={(option) => signer !== null && envelopeCipher(signer, option) === null}
        />
        <p className="segmented-hint">
          <CircleAlert size={ICON_SIZE} aria-hidden />
          {ENVELOPES[envelope].hint}
        </p>

        <div className="give give-above-heading" />
        <p className="login-heading" aria-live="polite">
          {signer === null && <Spinner />}
          {heading(login)}
        </p>
        <div className="give give-below-heading" />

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
      </div>
      {dialogOpen && <BrokerDownDialog onRefresh={onRefresh} />}
    </Page>
  );
}
