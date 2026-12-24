import type { ComponentType, SVGProps } from 'react';

/** Inline icons follow the font of the text beside them, so resizing a
 *  control's type resizes its icon too and no per-site pixel sizes drift. */
export const ICON_SIZE = '1.15em';

/** A choice drawn as a glyph plus its name (role buttons, segmented options). */
export interface LabelledIcon {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}
