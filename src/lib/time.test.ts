import { describe, expect, it } from 'vitest';

import { formatRemaining } from './time';

describe('formatRemaining', () => {
  it.each([
    [0, '0:00'],
    [9, '0:09'],
    [59, '0:59'],
    [60, '1:00'],
    [65, '1:05'],
    [600, '10:00'],
  ])('reads %i seconds as %s', (seconds, text) => {
    expect(formatRemaining(seconds)).toBe(text);
  });
});
