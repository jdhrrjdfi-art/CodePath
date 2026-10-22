import { useState } from 'react';
import type { LearningGoal } from '../domain/skills';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';
const options: [LearningGoal['kind'], string][] = [['language','Изучить язык с нуля'],['work','Хочу использовать его в работе'],['projects','Хочу создавать свои проекты'],['skill','Хочу освоить конкретный навык'],['improve','Усовершенствовать имеющиеся знания'],['custom','Своя цель'],['unsure','Пока не определился']];
export function LanguageGoal({ languageId }: { languageId: string }) {
  const { profile, updateLanguage } = useLearning();
  const goal = profile.languageLearning?.[languageId]?.goal;
  const [kind, setKind] = useState<LearningGoal['kind']>(goal?.kind ?? 'unsure');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [saved, setSaved] = useState(false);
  return <details className="language-goal"><summary>Твоя цель {goal ? '· можно изменить' : '· необязательно'}</summary><p>Только для этого языка. Можно оставить пустой и вернуться позже; цель не означает наличие навыка.</p>
    <label>Зачем изучаешь?<select value={kind} onChange={event => { setKind(event.target.value as LearningGoal['kind']); setSaved(false); }}>{options.map(([id,title]) => <option key={id} value={id}>{title}</option>)}</select></label>
    <label>Подробнее, если хочешь<textarea maxLength={500} value={description} onChange={event => { setDescription(event.target.value); setSaved(false); }} /></label>
    <Button variant="secondary" onClick={() => { updateLanguage(languageId, { goal: { kind, description } }); setSaved(true); }}>Сохранить цель</Button>{saved && <p role="status">Цель обновлена. Общий статус сохранения указан в приложении.</p>}
    <p>По этой цели ИИ подготовит программу, уроки и задания. В форме можно выбрать автоматическое ведение или сначала проверить предложение. Отправка начнётся только после твоего подтверждения.</p>
    <a className="button button-primary" href={'#/studio?language=' + encodeURIComponent(languageId)}>Составить программу по моей цели</a>
  </details>;
}
