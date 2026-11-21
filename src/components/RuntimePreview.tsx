import { t } from "../i18n/locale";
import { ArrowRight, Check, CheckCheck, CircleAlert, Eye, RotateCcw, ShieldCheck, Terminal, X } from 'lucide-react';
import type { LearningLesson } from '../domain/learning';
import type { useRuntime } from '../runtime/useRuntime';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';
import { useRef } from 'react';
import { useSurfaceMotion } from '../appearance/motion';

export function RuntimePreview({ runtime, onRun, next }: { runtime: ReturnType<typeof useRuntime>; onRun: () => void; next?: LearningLesson }) {
  const { saveState } = useLearning();
  const success = runtime.results.length > 0 && runtime.results.every((result) => result.passed);
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, runtime.status + ':' + runtime.document, success ? 'success' : runtime.status === 'running' ? 'run' : 'result', Boolean(runtime.document));
  const stateLabel = { idle: t("Код изменён"), running: t("Выполняем…"), error: t("Есть ошибка"), ready: t("Выполнено") }[runtime.status];
  const saveMessage = {
    saved: t("Все проверки пройдены. Прогресс сохранён на этом устройстве."),
    saving: t("Все проверки пройдены. Сохраняем прогресс…"),
    error: t("Все проверки пройдены, но сохранить прогресс не удалось. Проверьте предупреждение о хранилище."),
  }[saveState];
  return <section ref={surface} data-guide-target="preview" className="result-panel" aria-label={t("Результат выполнения")}>
    <div className="preview-toolbar">
      <span><Eye size={15} />{t("Предпросмотр")}</span>
      <span className={`runtime-state state-${runtime.status}`}>{stateLabel}<span className="status-dot" /></span>
    </div>
    <div className="preview-address">
      <span className="address-dots"><i /><i /><i /></span>
      <span><ShieldCheck size={11} />{t("ваша-идея.local")}</span>
      <button aria-label={t("Перезапустить предпросмотр")} onClick={onRun} className="icon-button"><RotateCcw size={13} /></button>
    </div>
    <div className="iframe-container">
      {runtime.document && <iframe key={runtime.document} ref={runtime.frameRef} title={t("Изолированный результат программы")} sandbox="allow-scripts" referrerPolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" srcDoc={runtime.document} />}
    </div>
    <div className="console-panel">
      <div className="console-title"><span><Terminal size={14} />{t("Консоль")}</span><span>{runtime.logs.length ? ["", (runtime.logs.length), t(" сообщ.")].join('') : t("Готова к работе")}</span></div>
      <div className="console-output" role="log" aria-label={t("Консоль программы")}>
        {runtime.logs.length ? runtime.logs.map((entry, index) => <div key={index} className={`console-entry console-${entry.level}`}><span>{entry.level === 'error' ? '×' : '›'}</span><code>{entry.message}</code></div>) : <p><span>›</span>{t("Вывод console.log появится здесь.")}</p>}
      </div>
    </div>
    {runtime.results.length > 0 && <div className={`test-feedback ${success ? 'test-success' : ''}`} aria-live="polite">
      <h3>{success ? <CheckCheck size={18} /> : <CircleAlert size={18} />}{success ? t("Получилось. Отличная работа!") : t("Ещё немного — и получится.")}</h3>
      <p>{success ? saveMessage : [t("Пройдено "), (runtime.results.filter((result) => result.passed).length), t(" из "), (runtime.results.length), t(" проверок. Вот что можно улучшить:")].join('')}</p>
      <ul>{runtime.results.map((result) => <li key={result.id} className={result.passed ? 'passed' : 'failed'}>{result.passed ? <Check size={14} /> : <X size={14} />}<span>{result.message}</span></li>)}</ul>
      {success && <Button onClick={() => { window.location.hash = next ? `/learn/${next.id}` : '/progress'; }}>{next ? t("Следующее занятие") : t("Посмотреть мой прогресс")}<ArrowRight size={15} /></Button>}
    </div>}
  </section>;
}
