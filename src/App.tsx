/**
 * Screen flow. One identity for the whole page (see `useLogin`), and one
 * relay client per visit to a role: leaving the role's first screen closes
 * the client but keeps the identity, so the extension is not asked again.
 *
 *   login ─┬─ merchant-compose ─ merchant-code
 *          └─ customer-redeem ─ customer-content
 */
import { useCallback, useState } from 'react';

import type { Role } from '@/components/roles';
import { readySigner, useLogin } from '@/lib/use-login';
import { RegbyClient, usableSpec, type DmSpec, type MintedCode } from '@/services/regby/client';
import { CustomerContentScreen } from '@/screens/CustomerContentScreen';
import { CustomerRedeemScreen } from '@/screens/CustomerRedeemScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { MerchantCodeScreen } from '@/screens/MerchantCodeScreen';
import { MerchantComposeScreen } from '@/screens/MerchantComposeScreen';

type Screen =
  | { kind: 'login' }
  | { kind: 'merchant-compose' }
  | { kind: 'merchant-code'; minted: MintedCode; content: string }
  | { kind: 'customer-redeem' }
  | { kind: 'customer-content'; content: string; code: string; from: string };

const HOME: Record<Role, Screen> = {
  merchant: { kind: 'merchant-compose' },
  customer: { kind: 'customer-redeem' },
};

export function App() {
  const { login, skipExtension } = useLogin();
  const [screen, setScreen] = useState<Screen>({ kind: 'login' });
  // The picked spec; `spec` below falls back when the signer lacks it.
  const [preferredSpec, setPreferredSpec] = useState<DmSpec>('nip17');
  const [client, setClient] = useState<RegbyClient | null>(null);
  const [draft, setDraft] = useState('');
  // Whether the code screen also shows the text as a QR; a merchant preference,
  // so it survives leaving the role unlike the draft.
  const [showQr, setShowQr] = useState(true);

  const signer = readySigner(login);
  const spec = signer === null ? preferredSpec : usableSpec(signer, preferredSpec);

  const enter = useCallback(
    (role: Role) => {
      if (signer === null) return;
      setClient(new RegbyClient(signer, spec));
      setScreen(HOME[role]);
    },
    [signer, spec],
  );

  const leave = useCallback(() => {
    client?.close();
    setClient(null);
    setDraft('');
    setScreen({ kind: 'login' });
  }, [client]);

  const mint = useCallback(
    async (content: string) => {
      if (!client) return;
      const minted = await client.mint(content);
      setScreen({ kind: 'merchant-code', minted, content });
    },
    [client],
  );

  const redeem = useCallback(
    async (code: string) => {
      if (!client) return;
      const { content, from } = await client.redeem(code);
      setScreen({ kind: 'customer-content', content, code, from });
    },
    [client],
  );

  switch (screen.kind) {
    case 'login':
      return (
        <LoginScreen
          login={login}
          spec={spec}
          onSpec={setPreferredSpec}
          onRole={enter}
          onSkipExtension={skipExtension}
        />
      );
    case 'merchant-compose':
      return (
        <MerchantComposeScreen
          draft={draft}
          onDraft={setDraft}
          showQr={showQr}
          onShowQr={setShowQr}
          onGenerate={mint}
          onBack={leave}
        />
      );
    case 'merchant-code':
      return (
        <MerchantCodeScreen
          minted={screen.minted}
          content={screen.content}
          showQr={showQr}
          onRegenerate={() => {
            // The old code is expired or in conflict; stop listening for it before re-minting.
            screen.minted.stop();
            return mint(screen.content);
          }}
          onBack={() => {
            screen.minted.stop();
            setScreen({ kind: 'merchant-compose' });
          }}
        />
      );
    case 'customer-redeem':
      return <CustomerRedeemScreen onRedeem={redeem} onBack={leave} />;
    case 'customer-content':
      return (
        <CustomerContentScreen
          content={screen.content}
          code={screen.code}
          from={screen.from}
          onBack={() => setScreen({ kind: 'customer-redeem' })}
        />
      );
  }
}
