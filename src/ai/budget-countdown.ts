export type BudgetClockAnchor = Readonly<{ serverNow: number; clientNow: number }>;

export function remainingBudgetSeconds(resetAt: number, anchor: BudgetClockAnchor, now = Date.now()): number {
  const remaining = resetAt - anchor.serverNow - (now - anchor.clientNow);
  return Math.max(0, Math.ceil(remaining / 1000));
}

export function formatBudgetCountdown(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function shouldSyncBudgetAtZero(resetAt: number | null | undefined, seconds: number | null, lastSyncedResetAt: number | null): boolean {
  return Number.isFinite(resetAt) && seconds === 0 && resetAt !== lastSyncedResetAt;
}
