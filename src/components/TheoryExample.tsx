import { t } from "../i18n/locale";
import { useState } from 'react';
import type { TheoryStep } from '../domain/lesson-flow';

export function HtmlExample({ examples }: { examples: NonNullable<TheoryStep['example']> }) {
  const [selected, setSelected] = useState(0);
  const html = examples[selected].html;
  const source = '<!doctype html><html lang="ru"><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>body{font:16px system-ui;color:#172018;background:#f7f8f3;padding:12px;margin:0}h1{font-size:28px}</style></head><body>' + html + '</body></html>';
  return <div className="theory-example">
    <div className="theory-example-controls" role="group" aria-label={t("Изменить HTML-пример")}>
      {examples.map((example, index) => <button key={example.label} className="button button-secondary" aria-pressed={selected === index} onClick={() => setSelected(index)}>{example.label}</button>)}
    </div>
    <pre><code>{html}</code></pre>
    <iframe title={t("Живой пример HTML")} sandbox="" referrerPolicy="no-referrer" srcDoc={source} />
    <p className="muted">{t("Браузер отображает выбранный HTML. Это пример, не ваше решение.")}</p>
  </div>;
}
