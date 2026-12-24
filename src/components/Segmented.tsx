/**
 * Segmented toggle: a grey track with one thumb that slides under the picked
 * option. `--count` and `--thumb` come from the markup, so the geometry
 * follows the option list instead of being written per option; `data-value`
 * lets a stylesheet tint the thumb by the pick.
 */
import type { CSSProperties } from 'react';

import { ICON_SIZE, type LabelledIcon } from './icon';

interface SegmentedProps<T extends string> {
  /** Screen-reader name of the group. */
  ariaLabel: string;
  order: readonly T[];
  options: Record<T, LabelledIcon>;
  value: T;
  onChange: (value: T) => void;
  /** Options shown but not pickable, such as an envelope the signer lacks. */
  isDisabled?: (value: T) => boolean;
}

export function Segmented<T extends string>({ ariaLabel, order, options, value, onChange, isDisabled }: SegmentedProps<T>) {
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={ariaLabel}
      data-value={value}
      style={{ '--count': order.length, '--thumb': order.indexOf(value) } as CSSProperties}
    >
      {order.map((option) => {
        const { label, Icon } = options[option];
        return (
          <button
            key={option}
            type="button"
            role="radio"
            className="segment"
            aria-checked={value === option}
            disabled={isDisabled?.(option)}
            onClick={() => onChange(option)}
          >
            <Icon width={ICON_SIZE} height={ICON_SIZE} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
