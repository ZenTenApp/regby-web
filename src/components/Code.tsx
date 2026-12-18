/**
 * The 8-digit code as four coloured pairs, read-only for the merchant and as
 * inputs for the customer. Both share the grouping and colours so the digits
 * a customer types sit under the same bars they read off the merchant screen.
 */
import { CODE_LENGTH } from '@regby/sdk';
import { Clipboard } from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from 'react';

import { CLIPBOARD_BLOCKED_TEXT, readClipboard } from '@/lib/clipboard';

import { ICON_SIZE } from './icon';

/** Digits per coloured pair. */
const CODE_GROUP = 2;
const GROUP_COUNT = CODE_LENGTH / CODE_GROUP;
const GROUPS = Array.from({ length: GROUP_COUNT }, (_, i) => i);
const barColor = (group: number) => ({ '--bar': `var(--code-${group + 1})` }) as CSSProperties;

const groupOf = (value: string, group: number) =>
  value.slice(group * CODE_GROUP, (group + 1) * CODE_GROUP);

/**
 * An empty digit slot in a typed entry. A box can hold fewer digits than its
 * pair while later boxes are filled, so the entry keeps a gap there instead of
 * shifting the later digits left into it.
 */
const GAP = ' ';

/** A box's digits: its pair of the entry, gaps dropped. */
const pairOf = (entry: string, group: number) => groupOf(entry, group).replaceAll(GAP, '');

/** The boxes back as one entry, a short pair padded so later pairs keep their place. */
const joinPairs = (pairs: readonly string[]) =>
  pairs
    .map((pair) => pair.padEnd(CODE_GROUP, GAP))
    .join('')
    .trimEnd();

/** Where the next digit goes: the first gap, else the end. */
const nextSlot = (entry: string) => {
  const gap = entry.indexOf(GAP);
  return gap === -1 ? entry.length : gap;
};

/** Whether a CodeInput entry is a whole code, a digit in every slot. */
export const isCompleteCode = (entry: string) => entry.length === CODE_LENGTH && !entry.includes(GAP);

/** Whether a key or paste belongs to some other field rather than the code. */
const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null);

/** Clipboard text as code digits, or null if it is not purely digits. */
const pastedDigits = (text: string) => {
  const digits = text.replace(/\s+/g, '');
  return /^\d+$/.test(digits) ? digits.slice(0, CODE_LENGTH) : null;
};

/** Read-only code; an empty `code` (expired, or none to show) draws placeholders. */
export function CodeDisplay({ code }: { code: string }) {
  const empty = code === '';
  return (
    <div className="code-groups" role="img" aria-label={empty ? 'No ReGBY code' : `ReGBY code ${code}`}>
      {GROUPS.map((group) => (
        <div key={group} className="code-group" style={barColor(group)}>
          <div className="code-box" data-empty={empty}>
            {groupOf(code, group)}
          </div>
        </div>
      ))}
    </div>
  );
}

interface CodeInputProps {
  /** The entry: digits, with a gap where a box is short. Test it with `isCompleteCode`. */
  value: string;
  onChange: (entry: string) => void;
  disabled: boolean;
}

/**
 * Four two-digit boxes over one entry. Typing advances, Backspace on an empty
 * box steps back, and a paste anywhere fills from the first box.
 * Digits typed with no field focused land in the code too, so a hardware
 * keyboard needs no click first. Never autofocused: the on-screen keyboard
 * stays down until the customer taps a box, so it does not cover the screen.
 */
export function CodeInput({ value, onChange, disabled }: CodeInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [pasteBlocked, setPasteBlocked] = useState(false);
  const focus = (group: number) => refs.current[Math.max(0, Math.min(group, GROUP_COUNT - 1))]?.focus();
  // Read by the document listeners, which are bound once per enable.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  /** Sets the whole entry and puts the caret where the next digit goes. A
   *  full code is left unfocused: it redeems at once and drops the keyboard. */
  const fill = (next: string) => {
    onChangeRef.current(next);
    if (!isCompleteCode(next)) focus(Math.floor(nextSlot(next) / CODE_GROUP));
  };

  useEffect(() => {
    if (disabled) return;
    const onDocumentKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
      const current = valueRef.current;
      let next: string;
      if (/^\d$/.test(event.key)) {
        if (isCompleteCode(current)) return;
        const slot = nextSlot(current);
        next = current.slice(0, slot) + event.key + current.slice(slot + 1);
      } else if (event.key === 'Backspace') {
        next = current.slice(0, -1).trimEnd();
      } else {
        return;
      }
      event.preventDefault();
      fill(next);
    };
    const onDocumentPaste = (event: globalThis.ClipboardEvent) => {
      if (isEditable(event.target)) return;
      const digits = pastedDigits(event.clipboardData?.getData('text') ?? '');
      if (digits === null) return;
      event.preventDefault();
      fill(digits);
    };
    document.addEventListener('keydown', onDocumentKey);
    document.addEventListener('paste', onDocumentPaste);
    return () => {
      document.removeEventListener('keydown', onDocumentKey);
      document.removeEventListener('paste', onDocumentPaste);
    };
    // `fill` reads only refs, so binding it once per enable is enough.
  }, [disabled]);

  const setGroup = (group: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, CODE_GROUP);
    // Rebuild from the pairs, gaps kept, so editing a middle box never shifts the rest.
    onChange(joinPairs(GROUPS.map((g) => (g === group ? digits : pairOf(value, g)))));
    if (digits.length === CODE_GROUP && group < GROUP_COUNT - 1) focus(group + 1);
  };

  const onKeyDown = (group: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && event.currentTarget.value === '' && group > 0) {
      event.preventDefault();
      focus(group - 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const digits = pastedDigits(event.clipboardData.getData('text'));
    if (digits === null) return;
    event.preventDefault();
    fill(digits);
  };

  const pasteButton = async () => {
    const text = await readClipboard();
    setPasteBlocked(text === null);
    const digits = text === null ? null : pastedDigits(text);
    if (digits !== null) fill(digits);
  };

  return (
    <div className="code-input" data-keyboard-reveal="">
      <div className="code-groups">
        {GROUPS.map((group) => (
          <div key={group} className="code-group" style={barColor(group)}>
            <input
              ref={(node) => {
                refs.current[group] = node;
              }}
              className="code-box"
              name={`code-${group + 1}`}
              value={pairOf(value, group)}
              onChange={(event) => setGroup(group, event.target.value)}
              onKeyDown={(event) => onKeyDown(group, event)}
              onPaste={onPaste}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={CODE_GROUP}
              // A blank placeholder only enables `:placeholder-shown`, which draws the empty-pair dashes.
              placeholder=" "
              disabled={disabled}
              aria-label={`Code digits ${group * CODE_GROUP + 1} to ${(group + 1) * CODE_GROUP}`}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn code-action"
        disabled={disabled}
        onClick={() => void pasteButton()}
      >
        <Clipboard size={ICON_SIZE} />
        Paste
      </button>
      {pasteBlocked && <p className="field-hint">{CLIPBOARD_BLOCKED_TEXT}</p>}
    </div>
  );
}
