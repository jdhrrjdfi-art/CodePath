import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { resetLocalData } from '../storage/database';
import { Sheet } from './Sheet';
import { Button } from './ui';

export function ResetData() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function close() { if (!busy) { setOpen(false); setWord(''); setError(''); } }
  async function reset() {
    if (word.trim() !== 'СБРОС' || busy) return;
    setBusy(true);
    try { await resetLocalData(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Сброс не выполнен. Обнови приложение.'); setBusy(false); }
  }
  return <div className="reset-data"><h3>Начать с чистого листа</h3><p>Удалить локальный прогресс, настройки и весь написанный код. Файлы компьютера и снапшоты не затрагиваются.</p><Button variant="secondary" className="danger-button" onClick={() => setOpen(true)}><Trash2 size={16} />Сбросить все данные</Button>
    <Sheet open={open} title="Сбросить все данные?" onClose={close} className="reset-sheet">
      <p>Будут удалены все написанные программы и черновики, результаты уроков и упражнений, теория, история помощи, выбранные языки, интенсивность и настройки. Приложение вернётся к первому запуску.</p>
      <p>Это действие нельзя отменить. Экспорт истории не содержит всех черновиков, а импорт пока не реализован. Он не позволит восстановить приложение после сброса.</p>
      <form onSubmit={(event) => { event.preventDefault(); void reset(); }}><label className="reset-confirmation">Введи СБРОС для подтверждения<input autoComplete="off" spellCheck={false} value={word} onChange={(event) => setWord(event.target.value)} disabled={busy} /></label>
        {error && <p role="alert">{error}</p>}<div className="sheet-actions"><Button variant="secondary" onClick={close} type="button" disabled={busy}>Отмена</Button><Button className="danger-button" type="submit" disabled={busy || word.trim() !== 'СБРОС'}>{busy ? 'Сбрасываем данные…' : 'Подтвердить полный сброс'}</Button></div>
      </form>
    </Sheet>
  </div>;
}
