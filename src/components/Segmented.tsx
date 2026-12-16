/**
 * Segmented toggle: a grey track with one thumb that slides under the picked
 * option. `--count` and `--thumb` come from the markup, so the geometry
 * follows the option list instead of being written per option.
 */
import type { ComponentType, CSSProperties, SVGProps } from 'react';

import { ICON_SIZE } from './icon';

export interface SegmentOption {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

interface SegmentedProps<T extends string> {
  /** Screen-reader name of the group. */
  label: string;
  order: readonly T[];
  options: Record<T, SegmentOption>;
  value: T;
  onChange: (value: T) => void;
  /** Options shown but not pickable, such as a spec the signer lacks. */
  isDisabled?: (value: T) => boolean;
}

export function Segmented<T extends string>({ label, order, options, value, onChange, isDisabled }: SegmentedProps<T>) {
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      style={{ '--count': order.length, '--thumb': order.indexOf(value) } as CSSProperties}
    >
      {order.map((option) => {
        const { label: text, Icon } = options[option];
        return (
          <button
            key={option}
            type="button"
            role="radio"
            className="segment"
            aria-checked={value === option}
            disabled={isDisabled?.(option) ?? false}
            onClick={() => onChange(option)}
          >
            <Icon width={ICON_SIZE} height={ICON_SIZE} />
            {text}
          </button>
        );
      })}
    </div>
  );
}
