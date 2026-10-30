import {useAccounts} from '../accounts/account-context';
import { t } from "../i18n/locale";
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { resetLocalData } from '../storage/database';
import { Sheet } from './Sheet';
import { Button } from './ui';

export function ResetData() {
  const accounts=useAccounts();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function close() { if (!busy) { setOpen(false); setWord(''); setError(''); } }
  async function reset() {
    if (word.trim() !== t("СБРОС") || busy) return;
    setBusy(true);
    try { await accounts.resetSession(); await resetLocalData(); }
    catch (error) { setError(error instanceof Error ? error.message : t("Сброс не выполнен. Обнови приложение.")); setBusy(false); }
  }
  return <div className="reset-data"><h3>{t("Начать с чистого листа")}</h3><p>{t("Удалить локальный прогресс, настройки и весь написанный код. Файлы компьютера и снапшоты не затрагиваются.")}</p><Button variant="secondary" className="danger-button" onClick={() => setOpen(true)}><Trash2 size={16} />{t("Сбросить все данные")}</Button>
    <Sheet open={open} title={t("Сбросить все данные?")} onClose={close} className="reset-sheet">
      <p>{t("Будут удалены все написанные программы и черновики, результаты уроков и упражнений, теория, история помощи, выбранные языки, интенсивность и настройки. Приложение вернётся к первому запуску.")}</p>
      <p>{t('Облачный аккаунт и прогресс на сервере этим действием не удаляются')}</p>
      <p>{t('Ты выйдешь из аккаунта и начнёшь настройку заново; серверная копия останется до следующего явного входа')}</p>
      <p>{t('Это действие нельзя отменить. Перед сбросом сохрани нужный код отдельно: файл истории не содержит всех черновиков.')}</p>
      <form onSubmit={(event) => { event.preventDefault(); void reset(); }}><label className="reset-confirmation">{t("Введи СБРОС для подтверждения")}<input autoComplete="off" spellCheck={false} value={word} onChange={(event) => setWord(event.target.value)} disabled={busy} /></label>
        {error && <p role="alert">{error}</p>}<div className="sheet-actions"><Button variant="secondary" onClick={close} type="button" disabled={busy}>{t("Отмена")}</Button><Button className="danger-button" type="submit" disabled={busy || word.trim() !== t("СБРОС")}>{busy ? t("Сбрасываем данные…") : t("Подтвердить полный сброс")}</Button></div>
      </form>
    </Sheet>
  </div>;
}
