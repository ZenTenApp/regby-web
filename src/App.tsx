/**
 * Screen flow. One identity and one broker key (agreed by its sources) for the
 * whole page, and one ReGBY client per visit to a role: leaving the role's
 * first screen closes the client but keeps both, so neither the extension nor
 * the broker's sources are asked again. One Guardian reporter per page, so a
 * broker key problem is reported before anyone signs in, and a report
 * outlasts the role it came from.
 * Each role's requests run through `@regby/react`, whose hooks stop a code
 * and abort a redeem the user walks away from.
 *
 *   login ─┬─ merchant-compose ─ merchant-code
 *          └─ customer-redeem ─ customer-content
 */
import { RegbyProvider, useBrokerKey, useBrokerKeyReports, useRedeem, useRequest } from '@regby/react';
import type { Envelope, RegbyClient } from '@regby/sdk/client';
import { useState } from 'react';

import type { Role } from '@/components/roles';
import { REGBY_BROKER_QUORUM, REGBY_BROKER_SOURCES } from '@/config/regby';
import { readySigner, useLogin } from '@/lib/use-login';
import { createClient, createReporter, usableEnvelope } from '@/services/regby/client';
import { REGBY_ERROR_TEXT } from '@/services/regby/errors';
import { CustomerContentScreen } from '@/screens/CustomerContentScreen';
import { CustomerRedeemScreen } from '@/screens/CustomerRedeemScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { MerchantCodeScreen } from '@/screens/MerchantCodeScreen';
import { MerchantComposeScreen } from '@/screens/MerchantComposeScreen';

interface MerchantFlowProps {
  showQr: boolean;
  onShowQr: (show: boolean) => void;
  onLeave: () => void;
}

/** Compose, then the code for that text. A new code stops the last one. */
function MerchantFlow({ showQr, onShowQr, onLeave }: MerchantFlowProps) {
  const { request, snapshot, status, error, reset } = useRequest();
  // Kept from compose to code and back; leaving the role unmounts it.
  const [draft, setDraft] = useState('');
  // The text the code on show was asked for; null while composing.
  const [shared, setShared] = useState<string | null>(null);
  const busy = status === 'pending';
  const errorText = error === null ? null : REGBY_ERROR_TEXT[error.reason];

  if (shared === null) {
    return (
      <MerchantComposeScreen
        draft={draft}
        onDraft={setDraft}
        showQr={showQr}
        onShowQr={onShowQr}
        busy={busy}
        error={errorText}
        onGenerate={async (text) => {
          if ((await request(text)) !== null) setShared(text);
        }}
        onDismissError={reset}
        onBack={onLeave}
      />
    );
  }
  return (
    <MerchantCodeScreen
      snapshot={snapshot}
      content={shared}
      showQr={showQr}
      busy={busy}
      error={errorText}
      onRegenerate={() => void request(shared)}
      onBack={() => {
        reset();
        setShared(null);
      }}
    />
  );
}

/** Redeem a code, then its text. Clear or Back from the text starts over. */
function CustomerFlow({ onLeave }: { onLeave: () => void }) {
  const { redeem, redeemed, status, error, reset } = useRedeem();

  if (redeemed !== null) {
    return <CustomerContentScreen content={redeemed.content} code={redeemed.code} from={redeemed.from} onBack={reset} />;
  }
  return (
    <CustomerRedeemScreen
      busy={status === 'pending'}
      error={error?.reason ?? null}
      onRedeem={async (code) => (await redeem(code)) !== null}
      onDismissError={reset}
      onBack={onLeave}
    />
  );
}

interface Visit {
  role: Role;
  client: RegbyClient;
}

/** A new page load is the only way to ask the broker's sources again. */
const reloadPage = () => window.location.reload();

export function App() {
  const { login, skipExtension } = useLogin();
  // Here rather than on the login screen, so Back to it never asks again.
  const broker = useBrokerKey(REGBY_BROKER_SOURCES, { quorum: REGBY_BROKER_QUORUM });
  // The picked envelope; `envelope` below falls back when the signer lacks it.
  const [preferred, setPreferred] = useState<Envelope>('nip17');
  const [visit, setVisit] = useState<Visit | null>(null);
  // Whether the code screen also shows the text as a QR; a merchant preference,
  // so it survives leaving the role, unlike the draft in `MerchantFlow`.
  const [showQr, setShowQr] = useState(true);

  const signer = readySigner(login);
  const [reporter] = useState(createReporter);
  useBrokerKeyReports(reporter, broker);
  const envelope = signer === null ? preferred : usableEnvelope(signer, preferred);

  const enter = (role: Role) => {
    if (signer === null || broker.status !== 'resolved') return;
    setVisit({ role, client: createClient(signer, envelope, broker.pubkey, reporter) });
  };

  // Closed here, not in an effect cleanup, which StrictMode would run on a live client.
  const leave = () => {
    visit?.client.close();
    setVisit(null);
  };

  if (visit === null) {
    return (
      <LoginScreen
        login={login}
        envelope={envelope}
        onEnvelope={setPreferred}
        onRole={enter}
        onSkipExtension={skipExtension}
        broker={broker}
        onRefresh={reloadPage}
      />
    );
  }
  return (
    <RegbyProvider client={visit.client}>
      {visit.role === 'merchant' ? (
        <MerchantFlow showQr={showQr} onShowQr={setShowQr} onLeave={leave} />
      ) : (
        <CustomerFlow onLeave={leave} />
      )}
    </RegbyProvider>
  );
}
