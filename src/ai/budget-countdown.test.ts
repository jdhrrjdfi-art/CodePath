import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatBudgetCountdown, remainingBudgetSeconds, shouldSyncBudgetAtZero } from './budget-countdown';

describe('AI budget countdown', () => {
  afterEach(() => vi.useRealTimers());

  it('formats elapsed time as MM:SS', () => {
    expect(formatBudgetCountdown(3582)).toBe('59:42');
    expect(formatBudgetCountdown(0)).toBe('00:00');
    expect(formatBudgetCountdown(-5)).toBe('00:00');
  });

  it('decrements by wall-clock seconds and catches up after a background pause', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const anchor = { serverNow: 100_000, clientNow: Date.now() };
    const resetAt = 160_000;
    expect(formatBudgetCountdown(remainingBudgetSeconds(resetAt, anchor))).toBe('01:00');
    vi.advanceTimersByTime(1000);
    expect(formatBudgetCountdown(remainingBudgetSeconds(resetAt, anchor))).toBe('00:59');
    vi.advanceTimersByTime(30_000);
    expect(formatBudgetCountdown(remainingBudgetSeconds(resetAt, anchor))).toBe('00:29');
  });

  it('reaches zero and requests one server resync per reset boundary', () => {
    const resetAt = 5000;
    const anchor = { serverNow: 1000, clientNow: 1000 };
    expect(remainingBudgetSeconds(resetAt, anchor, 4999)).toBe(1);
    expect(remainingBudgetSeconds(resetAt, anchor, 5000)).toBe(0);
    expect(shouldSyncBudgetAtZero(resetAt, 0, null)).toBe(true);
    expect(shouldSyncBudgetAtZero(resetAt, 0, resetAt)).toBe(false);
    expect(shouldSyncBudgetAtZero(resetAt + 3_600_000, 0, resetAt)).toBe(true);
    expect(shouldSyncBudgetAtZero(resetAt, 1, null)).toBe(false);
  });
});
