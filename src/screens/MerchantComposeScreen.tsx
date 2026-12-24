/** Merchant step 1: the text to share, then mint a code for it. */
import { fitsRelays } from '@regby/sdk';
import { Clipboard, X } from 'lucide-react';
import { useState } from 'react';

import { Page, ScreenHeader } from '@/components/Layout';
import { Spinner } from '@/components/Spinner';
import { Switch } from '@/components/Switch';
import { ICON_SIZE } from '@/components/icon';
import { CLIPBOARD_BLOCKED_TEXT, readClipboard } from '@/lib/clipboard';

/** A round cap under the relays' limit for plain letters (1025). Line breaks,
 *  quotes and other scripts take more room, so the fit is also checked live. */
const MAX_CHARS = 1000;

interface MerchantComposeScreenProps {
  draft: string;
  onDraft: (text: string) => void;
  showQr: boolean;
  onShowQr: (show: boolean) => void;
  /** A code request for this text is on its way. */
  busy: boolean;
  /** Why the last request failed, worded. */
  error: string | null;
  onGenerate: (content: string) => void;
  /** The text changed, so the last failure no longer applies. */
  onDismissError: () => void;
  onBack: () => void;
}

export function MerchantComposeScreen({
  draft,
  onDraft,
  showQr,
  onShowQr,
  busy,
  error,
  onGenerate,
  onDismissError,
  onBack,
}: MerchantComposeScreenProps) {
  const [pasteError, setPasteError] = useState(false);
  const full = draft.length >= MAX_CHARS;
  // Under the character cap yet too big once wrapped: refuse before minting, not after.
  const fits = fitsRelays(draft);

  const paste = async () => {
    const text = await readClipboard();
    setPasteError(text === null);
    // A programmatic value skips the textarea's maxLength, so cap it here too.
    if (text !== null) onDraft((draft + text).slice(0, MAX_CHARS));
  };

  return (
    <Page role="merchant">
      <ScreenHeader role="merchant" onBack={onBack} />
      <p className="subtitle">
        Input text below for sharing or leave empty for pairing npubs exclusively. ({MAX_CHARS} maximum characters
        supported)
      </p>

      <div className="field">
        <label htmlFor="content" className="visually-hidden">
          Content to share
        </label>
        <textarea
          id="content"
          // The merchant came here to type; the text field is the whole task.
          autoFocus
          value={draft}
          maxLength={MAX_CHARS}
          aria-describedby="content-count"
          disabled={busy}
          onChange={(event) => {
            onDraft(event.target.value);
            if (error !== null) onDismissError();
          }}
        />
      </div>
      <div className="field-footer">
        <div id="content-count" className="field-count" data-full={full || !fits}>
          <span>
            {draft.length}/{MAX_CHARS}
          </span>
          {fits ? (
            full && <span role="status">Limit reached, {MAX_CHARS} characters maximum.</span>
          ) : (
            <span role="status">Too long to send: line breaks, quotes and some characters take extra room.</span>
          )}
        </div>
        {/* One action at a time: an empty field can only be pasted into, a filled one only cleared. */}
        {draft === '' ? (
          <button type="button" className="chip" disabled={busy} onClick={() => void paste()}>
            <Clipboard size={ICON_SIZE} />
            Paste
          </button>
        ) : (
          <button
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => {
              onDraft('');
              setPasteError(false);
            }}
          >
            <X size={ICON_SIZE} />
            Clear
          </button>
        )}
      </div>
      {pasteError && <p className="field-hint">{CLIPBOARD_BLOCKED_TEXT}</p>}

      {/* Only QR is live; the broker code is always minted and GlueCodes is not built yet. */}
      <div className="output-options" role="group" aria-label="Share as">
        <Switch label="QR" checked={showQr} onChange={onShowQr} disabled={busy} />
        <Switch label="ReGBY" checked disabled />
        <Switch label="GlueCodes" checked={false} disabled />
      </div>

      <div className="spacer" />
      <div className="stack">
        <button
          type="button"
          className="btn"
          disabled={busy || !fits}
          onClick={() => onGenerate(draft)}
        >
          {busy && <Spinner />}
          {busy ? 'Generating…' : 'Generate Code'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </Page>
  );
}
