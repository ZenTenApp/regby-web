/**
 * Merchant step 2: the shared text as a QR (when enabled) and the minted code
 * as digits, counting down to the code's expiry, and switching to "redeemed"
 * when the broker reports a customer. If anyone else typed the code in time,
 * nobody can tell whether the customer at the counter got the text, so the
 * code is void and, as after expiry, Generate is the only way on. A broker
 * that delivered other text is flagged.
 */
import { useCountdown } from '@regby/react';
import type { CodeSnapshot } from '@regby/sdk/client';
import { CircleCheck, Clock, TriangleAlert } from 'lucide-react';

// Figma's own refresh glyph rather than lucide's, to match the design.
import RefreshIcon from '@/assets/icons/refresh.svg?react';
import { Alert } from '@/components/Alert';
import { CodeDisplay } from '@/components/Code';
import { CopyButton } from '@/components/CopyButton';
import { Page, ScreenHeader } from '@/components/Layout';
import { QrCode } from '@/components/QrCode';
import { Spinner } from '@/components/Spinner';
import { ICON_SIZE } from '@/components/icon';
import { npub, shortNpub } from '@/lib/npub';

function formatRemaining(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

interface MerchantCodeScreenProps {
  /** The code on show and what the broker reported about it (the SDK keeps
   *  the phase: a conflict outranks a redeem). Null while a new code is on
   *  its way, or once asking for it failed. */
  snapshot: CodeSnapshot | null;
  /** The shared text itself, carried by the QR; the code is the typed path. */
  content: string;
  showQr: boolean;
  /** A new code is on its way. */
  busy: boolean;
  /** Why asking for the new code failed, worded. */
  error: string | null;
  onRegenerate: () => void;
  onBack: () => void;
}

export function MerchantCodeScreen({ snapshot, content, showQr, busy, error, onRegenerate, onBack }: MerchantCodeScreenProps) {
  const phase = snapshot?.phase ?? null;
  // Only the live row shows the countdown; past it, no need to tick.
  const secondsLeft = useCountdown(snapshot?.phase === 'live' ? snapshot.expiresAt : null) ?? 0;
  const customer = snapshot?.customer ?? null;
  const tampered = snapshot?.textCheck === 'different';
  // Whether a customer may still type the code. Void by expiry or conflict,
  // or none yet: Generate is then the only way on.
  const codeLive = snapshot?.phase === 'live' || snapshot?.phase === 'redeemed';
  const liveCode = codeLive ? snapshot.code : '';
  // width/height rather than lucide's `size`, which the SVGR glyph lacks.
  const regenerateIcon = busy ? <Spinner /> : <RefreshIcon width={ICON_SIZE} height={ICON_SIZE} />;

  return (
    <Page role="merchant">
      <ScreenHeader role="merchant" onBack={onBack} />
      {showQr && (
        <>
          <QrCode value={content} label="QR code of the shared text" />
          <p className="divider">or share ReGBY Code</p>
        </>
      )}

      {phase === 'live' && (
        <div className="code-status-row">
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            aria-label="Generate a new code"
            onClick={onRegenerate}
          >
            {regenerateIcon}
          </button>
          <p className="status">
            <Clock size={ICON_SIZE} />
            Expires in {formatRemaining(secondsLeft)}
          </p>
          <CopyButton variant="icon" text={liveCode} label="code" />
        </div>
      )}
      {phase === 'expired' && <p className="status code-status">Code expired. Generate a new code.</p>}
      {phase === 'redeemed' && customer !== null && (
        <p className="status code-status" data-tone="success">
          <CircleCheck size={ICON_SIZE} />
          Redeemed by {shortNpub(customer)}
          <CopyButton variant="icon" text={npub(customer)} label="customer npub" />
        </p>
      )}
      {phase === 'conflict' && (
        <p className="status code-status" data-tone="warning" role="alert">
          <TriangleAlert size={ICON_SIZE} aria-hidden />
          <strong>Warning</strong> Please confirm with customer.
        </p>
      )}
      {tampered && (
        <Alert title="Text mismatch">
          ReGBY delivered different text than you shared. Do not rely on this exchange.
        </Alert>
      )}

      {/* Only the code dies, by expiry or conflict; the QR carries the text itself and stays valid. */}
      <CodeDisplay code={liveCode} />
      {!codeLive && (
        <button type="button" className="btn code-action" disabled={busy} onClick={onRegenerate}>
          {regenerateIcon}
          Generate
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </Page>
  );
}
