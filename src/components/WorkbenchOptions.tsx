import { isAndroidPreview } from '../platform/environment';
import { useState } from 'react';
import { PanelsTopLeft } from 'lucide-react';
import { t } from '../i18n/locale';
import { useLearning } from '../state/learning-context';
import { workbenchPreferences, type WorkbenchLayout } from '../learning/workbench';
import { Button } from './ui';
import { Sheet } from './Sheet';

export function useWorkbenchLayout() {
  const { profile } = useLearning();
  return workbenchPreferences(profile.settings.workbench).layout;
}

export function WorkbenchOptions() {
  const { profile, updateSettings } = useLearning();
  const [open, setOpen] = useState(false);
  const layout = workbenchPreferences(profile.settings.workbench).layout;
  if (isAndroidPreview()) return null;
  const choices: { id: WorkbenchLayout; title: string; description: string }[] = [
    { id: 'study', title: t('Учебный вид'), description: t('Условие слева, широкий редактор справа, результат под кодом.') },
    { id: 'columns', title: t('Три панели рядом'), description: t('Условие, редактор и результат в одной строке на широком экране.') },
  ];
  return <>
    <Button variant="ghost" onClick={() => setOpen(true)} aria-label={t('Вид рабочего места')}><PanelsTopLeft size={17} /><span className="workbench-options-label">{t('Вид')}</span></Button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('Вид рабочего места')} className="workbench-options">
      <p>{t('Выбери удобное расположение. Код, результаты и настройки редактора сохранятся.')}</p>
      <div className="workbench-layout-choices" role="group" aria-label={t('Расположение панелей')}>
        {choices.map(choice => <button type="button" key={choice.id} aria-pressed={layout === choice.id} onClick={() => updateSettings({ workbench: { version: 1, layout: choice.id } })}>
          <span className={'workbench-layout-preview workbench-layout-' + choice.id} aria-hidden="true"><i /><i /><i /></span>
          <strong>{choice.title}</strong><span>{choice.description}</span>
        </button>)}
      </div>
      <p>{t('На узком экране используй вкладки «Задание», «Мой код» и «Результат». После запуска откроется результат.')}</p>
      <Button onClick={() => setOpen(false)}>{t('Вернуться к практике')}</Button>
    </Sheet>
  </>;
}
