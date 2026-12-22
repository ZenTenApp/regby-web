import { useCountdown } from '@regby/react';
import { Clock, TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { formatRemaining } from '@/lib/time';

/** How long the page waits before it reloads to ask the broker's sources
 *  again, the only way back from a blocked lookup. */
export const REFRESH_AFTER_MS = 60_000;

interface BrokerDownDialogProps {
  /** Reloads the page; the dialog calls it when its countdown runs out. */
  onRefresh: () => void;
  /** Hides the dialog and, with it, the countdown: the user reloads by hand. */
  onClose: () => void;
}

/**
 * Over the login card while the broker's key cannot be trusted (its sources
 * disagree, or too few answered). Every such verdict is reported to Guardian
 * (`useBrokerKeyReports`), which "Tech support notified" stands on. The
 * countdown starts when the dialog opens.
 */
export function BrokerDownDialog({ onRefresh, onClose }: BrokerDownDialogProps) {
  const [refreshAt] = useState(() => Date.now() + REFRESH_AFTER_MS);
  const secondsLeft = useCountdown(refreshAt) ?? 0;
  const titleId = useId();
  const bodyId = useId();
  const dialog = useRef<HTMLDivElement>(null);

  // Focus goes to the dialog, not its close button, so it is announced and
  // Escape reaches it without a focus ring the design does not have.
  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    if (secondsLeft === 0) onRefresh();
  }, [secondsLeft, onRefresh]);

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') onClose();
  };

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
        onKeyDown={closeOnEscape}
      >
        <button type="button" className="dialog-close" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </button>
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
