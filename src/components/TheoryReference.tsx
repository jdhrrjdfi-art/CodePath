import { t } from "../i18n/locale";
import { useId, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { LessonFlowDefinition } from '../domain/lesson-flow';
import { HtmlExample } from './TheoryExample';
import { Sheet } from './Sheet';
import { Button } from './ui';

export function TheoryReference({ flow, title, theory }: { flow?: LessonFlowDefinition; title: string; theory?: string }) {
  const [open, setOpen] = useState(false);
  const prefix = useId();
  const steps = flow?.steps ?? [{ id: 'overview', title: t("Основные понятия"), paragraphs: [theory ?? ''] }];
  return <><Button variant="ghost" onClick={() => setOpen(true)}><BookOpen size={16} />{t("Теория урока")}</Button>
    <Sheet open={open} title={t("Теория урока")} onClose={() => setOpen(false)} className="theory-reference">
      <p className="eyebrow">{title}</p><p>{flow?.introduction ?? t("Все авторские объяснения этого урока. Можно читать в любом порядке.")}</p>
      <nav className="reference-topics" aria-label={t("Темы справочника")}>{steps.map((step) => <Button key={step.id} variant="secondary" onClick={() => { const topic = document.getElementById(prefix + step.id); topic?.scrollIntoView({ block: 'start', behavior: 'instant' }); topic?.querySelector('h3')?.focus({ preventScroll: true }); }}>{step.title}</Button>)}</nav>
      {steps.map((step) => <section key={step.id} id={prefix + step.id} className="reference-topic"><h3 tabIndex={-1}>{step.title}</h3>{step.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{step.code && <pre className="theory-code"><code>{step.code}</code></pre>}{step.example && <HtmlExample examples={step.example} />}</section>)}
      <Button variant="secondary" onClick={() => setOpen(false)}>{t("Вернуться к практике")}</Button>
    </Sheet>
  </>;
}
