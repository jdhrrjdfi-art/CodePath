import { t } from "../i18n/locale";
import type { DailyGoal, DailyGoalDraft } from '../domain/preferences';
export type { DailyGoalDraft } from '../domain/preferences';
import { dailyGoalPresets } from '../learning/preferences';

export function goalDraft(goal: DailyGoal | null | undefined): DailyGoalDraft {
  return { choice: !goal ? 'none' : goal.kind === 'custom' ? 'custom' : goal.id, customMinutes: goal?.kind === 'custom' ? String(goal.minutes) : '' };
}

export function goalFromDraft(draft: DailyGoalDraft): DailyGoal | null {
  if (draft.choice === 'none') return null;
  if (draft.choice !== 'custom') return { kind: 'preset', id: draft.choice };
  const minutes = Number(draft.customMinutes);
  if (!draft.customMinutes.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error(t("Укажите целое число минут от 1 до 1440."));
  return { kind: 'custom', minutes };
}

export function DailyGoalPicker({ draft, onChange }: { draft: DailyGoalDraft; onChange: (draft: DailyGoalDraft) => void }) {
  return <fieldset className="daily-goal-picker"><legend>{t("Твой ежедневный ориентир")}</legend>
    <p>{t("Можно изменить позже. Это не таймер и не обязательство.")}</p>
    <div className="daily-goal-options">{[
      { id: 'none' as const, label: t("Пока без цели") }, ...dailyGoalPresets, { id: 'custom' as const, label: t("Свой вариант") },
    ].map((option) => <label key={option.id} data-motion-item><input type="radio" name="daily-goal" checked={draft.choice === option.id} onChange={() => onChange({ ...draft, choice: option.id })} /><span>{option.label}</span></label>)}</div>
    {draft.choice === 'custom' && <label className="custom-goal">{t("Свой вариант, минут")}<input type="number" inputMode="numeric" min={1} max={1440} step={1} required value={draft.customMinutes} onChange={(event) => onChange({ ...draft, customMinutes: event.target.value })} /></label>}
  </fieldset>;
}
