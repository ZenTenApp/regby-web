import { describe, expect, it } from 'vitest';

import { REGBY_ERROR_TEXT } from './errors';

describe('REGBY_ERROR_TEXT', () => {
  it('words every reason, so no failure shows a blank line', () => {
    for (const [reason, text] of Object.entries(REGBY_ERROR_TEXT)) {
      expect(text, reason).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('gives every refused redeem the same advice: a new code', () => {
    const refusals = ['regby_code_not_found', 'regby_code_expired', 'regby_code_already_redeemed', 'regby_code_locked'] as const;
    expect(new Set(refusals.map((reason) => REGBY_ERROR_TEXT[reason]))).toEqual(new Set(['Request and enter new code.']));
  });

  it('tells a busy broker to wait, not to fetch a new code', () => {
    expect(REGBY_ERROR_TEXT.regby_code_busy).toBe('ReGBY is busy right now. Try again in a moment.');
  });
});
