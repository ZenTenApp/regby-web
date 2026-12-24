import { useCountdown } from '@regby/react';
import { Clock, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { formatRemaining } from '@/lib/time';

/** How long the page waits before it reloads to ask the broker's sources
 *  again, the only way back from a blocked lookup. */
export const REFRESH_AFTER_MS = 60_000;

interface BrokerDownDialogProps {
  /** Reloads the page; the dialog calls it when its countdown runs out. */
  onRefresh: () => void;
}

/**
 * Over the login card while the broker's key cannot be trusted (its sources
 * disagree, or too few answered). Every such verdict is reported to Guardian
 * (`useBrokerKeyReports`), which "Tech support notified" stands on. It
 * cannot be closed: the card under it has nothing left to offer, so the
 * countdown, which starts when the dialog opens, is the only way out.
 */
export function BrokerDownDialog({ onRefresh }: BrokerDownDialogProps) {
  const [refreshAt] = useState(() => Date.now() + REFRESH_AFTER_MS);
  const secondsLeft = useCountdown(refreshAt) ?? 0;
  const titleId = useId();
  const bodyId = useId();
  const dialog = useRef<HTMLDivElement>(null);

  // Focus goes to the dialog itself, so it is announced and leaves the
  // inert card behind it.
  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    if (secondsLeft === 0) onRefresh();
  }, [secondsLeft, onRefresh]);

  return (
    <div className="veil">
      <div
        ref={dialog}
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
      >
        <TriangleAlert className="dialog-icon" aria-hidden />
        <h2 id={titleId} className="dialog-title">
          Service is out of order
        </h2>
        <p id={bodyId} className="dialog-body">
          Tech support notified.
        </p>
        <p className="dialog-countdown">
          <Clock aria-hidden />
          Refreshing in {formatRemaining(secondsLeft)}
        </p>
      </div>
    </div>
  );
}
