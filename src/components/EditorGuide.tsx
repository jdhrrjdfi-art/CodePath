import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Button } from './ui';

const webSteps = [
  { target: 'editor', panel: 'code', get title() { return t("Здесь вы пишете код"); }, text: 'Подсвеченная область — редактор. В index.html уже есть заготовка страницы. Меняйте её текст и теги; ваши изменения сохраняются автоматически, если хранилище браузера доступно.' },
  { target: 'files', panel: 'code', get title() { return t("Файлы страницы"); }, text: 'index.html — содержимое, style.css — оформление, script.js — действия. Для этого задания нужен только index.html. Остальные файлы пока не меняйте.' },
  { target: 'run', panel: 'code', get title() { return t("Запустить — увидеть результат"); }, text: 'Нажмите настоящую кнопку «Запустить». Браузер выполнит текущий код в изолированном предпросмотре. Это ещё не проверка задания.' },
  { target: 'preview', panel: 'preview', get title() { return t("Вот результат вашей программы"); }, text: 'Предпросмотр показывает настоящую страницу из ваших файлов. После изменений снова нажмите «Запустить». На телефоне панели переключаются кнопками «Код» и «Результат».' },
  { target: 'check', panel: 'code', get title() { return t("Проверить — сравнить с заданием"); }, text: 'Кнопка «Проверить» запускает код и тесты задания. Ниже результата появятся пройденные проверки и объяснения ошибок. Не всё получилось? Исправьте код и попробуйте ещё раз.' },
];

const pythonSteps = [
  { target: 'editor', panel: 'code', get title() { return t("Здесь вы пишете Python"); }, text: 'Это ваш файл main.py. Напишите команды под комментарием. Код сохраняется локально; если сохранение недоступно, приложение предупредит об этом.' },
  { target: 'files', panel: 'code', get title() { return t("Один файл — одна программа"); }, text: 'Расширение .py обозначает Python. HTML, CSS и JavaScript в этой среде не используются. Каждый запуск начинается с чистой памяти — код файла при этом остаётся.' },
  { target: 'run', panel: 'code', get title() { return t("Запустить — выполнить программу"); }, text: 'Кнопка загружает настоящий Python и выполняет ваш код. Первая загрузка может занять несколько секунд. Зависшую программу можно остановить кнопкой «Остановить».' },
  { target: 'preview', panel: 'preview', get title() { return t("Здесь появляется вывод print()"); }, text: 'Результат — текст, который действительно напечатала программа. Ошибки показаны отдельно с пояснением. На телефоне используйте вкладку «Результат».' },
  { target: 'check', panel: 'code', get title() { return t("Проверить — свериться с заданием"); }, text: 'Эта кнопка выполняет Python заново и сравнивает настоящий вывод с условием. Прогресс записывается только после проверки, не после обычного запуска.' },
];

export function EditorGuide({ onClose, kind = 'web' }: { onClose: (status: 'completed' | 'skipped') => void; kind?: 'web' | 'python' }) {
  const guideSteps = kind === 'python' ? pythonSteps : webSteps;
  const [index, setIndex] = useState(0);
  const step = guideSteps[index];
  const guide = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let highlighted: HTMLElement | null = null;
    const highlight = () => {
      const target = document.querySelector<HTMLElement>('[data-guide-target="' + step.target + '"]');
      if (!target) return;
      const panel = step.panel ? document.querySelector<HTMLButtonElement>('[data-guide-panel="' + step.panel + '"]') : null;
      if (panel?.getClientRects().length && panel.getAttribute('aria-pressed') !== 'true') panel.click();
      if (highlighted !== target) {
        highlighted?.classList.remove('guide-highlight');
        target.classList.add('guide-highlight');
        highlighted = target;
        const mobileAction = window.innerWidth <= 760 && (step.target === 'run' || step.target === 'check');
        target.scrollIntoView({ block: mobileAction ? 'end' : 'nearest', behavior: 'instant' });
        if (mobileAction) window.scrollBy(0, 108);
      }
    };
    const observer = new MutationObserver(highlight);
    observer.observe(document.getElementById('root')!, { childList: true, subtree: true });
    highlight();
    return () => { observer.disconnect(); highlighted?.classList.remove('guide-highlight'); };
  }, [step]);

  useEffect(() => {
    guide.current?.focus({ preventScroll: true });
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onCloseRef.current('skipped'); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);

  return <aside ref={guide} tabIndex={-1} className="editor-guide" data-guide-step={step.target} aria-label={t("Знакомство с редактором")}>
    <div className="guide-top"><p className="eyebrow">{t("ЗНАКОМСТВО С РЕДАКТОРОМ · ")}{index + 1} / {guideSteps.length}</p><button className="icon-button" onClick={() => onClose('skipped')} aria-label={t("Закрыть знакомство с редактором")}><X size={17} /></button></div>
    <h2 aria-live="polite">{t(step.title)}</h2><p>{t(step.text)}</p>
    <div className="guide-actions"><Button variant="ghost" onClick={() => onClose('skipped')}>{t("Пропустить")}</Button><div><Button variant="secondary" aria-label={t("Предыдущая подсказка редактора")} disabled={index === 0} onClick={() => setIndex((current) => Math.max(0, current - 1))}><ArrowLeft size={15} /></Button><Button onClick={() => index === guideSteps.length - 1 ? onClose('completed') : setIndex((current) => Math.min(guideSteps.length - 1, current + 1))}>{index === guideSteps.length - 1 ? t("Начать практику") : t("Дальше")}<ArrowRight size={15} /></Button></div></div>
  </aside>;
}
