import { describe, expect, it, vi } from 'vitest';

import { delay } from './delay';

describe('delay', () => {
  it('resolves only once the time has passed', async () => {
    vi.useFakeTimers();
    let done = false;
    void delay(50).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(49);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});
