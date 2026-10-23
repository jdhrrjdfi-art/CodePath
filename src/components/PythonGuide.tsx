import { t } from "../i18n/locale";
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useLessonGuide } from './lesson-guide-context';
import { Button } from './ui';

const steps = [
  { target: 'files', panel: 'code', get title() { return t("Открой вкладку «Мой код»"); }, desktopTitle: 'Найди main.py', text: '«Задание» объясняет цель, «Мой код» открывает main.py, а «Результат» показывает вывод программы.' },
  { target: 'editor', panel: 'code', get title() { return t("Измени программу в main.py"); }, text: 'Напиши программу или измени подготовленный пример. Ориентируйся на цель текущего упражнения.' },
  { target: 'run', panel: 'code', get title() { return t("Нажми «Запустить»"); }, text: '«Запустить» показывает, что делает программа. Первая загрузка Python может занять несколько секунд.' },
  { target: 'preview', panel: 'preview', get title() { return t("Посмотри «Результат»"); }, text: 'Здесь появится то, что вывел print(). Если результат не такой, вернись в «Код», исправь его и запусти снова.' },
  { target: 'check', panel: 'preview', get title() { return t("Теперь нажми «Проверить»"); }, text: '«Проверить» сравнивает результат с условием задания. После проверки можно исправить код или перейти дальше.' },
];

export function usePythonGuide() {
  const guide = useLessonGuide();
  const [index, setIndex] = useState(0);
  const step = steps[index];
  useEffect(() => {
    if (!guide?.open) return;
    const scheduled = requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>('.python-guide');
      element?.focus({ preventScroll: true });
      const anchor = step.target === 'files' || step.target === 'editor' ? '.code-panel' : step.target === 'preview' ? '.python-result' : '.workspace-heading';
      if (window.innerWidth <= 760) document.querySelector(anchor)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      else element?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) guide.close('skipped'); };
    window.addEventListener('keydown', close);
    return () => { cancelAnimationFrame(scheduled); window.removeEventListener('keydown', close); };
  }, [guide?.open, step, guide?.close]);
  useEffect(() => {
    if (!guide?.open) { setIndex(0); return; }
    const panel = document.querySelector<HTMLButtonElement>('[data-guide-panel="' + step.panel + '"]');
    if (panel?.getClientRects().length && panel.getAttribute('aria-pressed') !== 'true') panel.click();
    const target = document.querySelector<HTMLElement>('[data-guide-target="' + step.target + '"]');
    target?.classList.add('guide-highlight');
    return () => { target?.classList.remove('guide-highlight'); };
  }, [guide?.open, step]);
  if (!guide?.open) return { target: null, content: null };
  const title = index === 0 && window.innerWidth > 760 ? step.desktopTitle : step.title;
  return { target: step.target, content: <aside tabIndex={-1} className="python-guide" data-guide-step={step.target} aria-label={t("Знакомство с редактором")}>
    <div className="guide-top"><p className="eyebrow">{t("ШАГ ")}{index + 1} / {steps.length}</p><button className="icon-button" aria-label={t("Закрыть знакомство с редактором")} onClick={() => guide.close('skipped')}><X size={16} /></button></div>
    <h2>{title && t(title)}</h2><p>{t(step.text)}</p>
    <div className="guide-actions"><Button variant="ghost" onClick={() => guide.close('skipped')}>{t("Пропустить")}</Button><div><Button variant="secondary" aria-label={t("Предыдущая подсказка редактора")} disabled={index === 0} onClick={() => setIndex((value) => value - 1)}><ArrowLeft size={14} /></Button><Button onClick={() => index === steps.length - 1 ? guide.close('completed') : setIndex((value) => Math.min(value + 1, steps.length - 1))}>{index === steps.length - 1 ? t("Начать практику") : t("Дальше")}<ArrowRight size={14} /></Button></div></div>
  </aside> };
}
