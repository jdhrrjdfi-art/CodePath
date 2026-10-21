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
  const stateLabel = { idle: 'Код изменён', running: 'Выполняем…', error: 'Есть ошибка', ready: 'Выполнено' }[runtime.status];
  const saveMessage = {
    saved: 'Все проверки пройдены. Прогресс сохранён на этом устройстве.',
    saving: 'Все проверки пройдены. Сохраняем прогресс…',
    error: 'Все проверки пройдены, но сохранить прогресс не удалось. Проверьте предупреждение о хранилище.',
  }[saveState];
  return <section ref={surface} data-guide-target="preview" className="result-panel" aria-label="Результат выполнения">
    <div className="preview-toolbar">
      <span><Eye size={15} />Предпросмотр</span>
      <span className={`runtime-state state-${runtime.status}`}>{stateLabel}<span className="status-dot" /></span>
    </div>
    <div className="preview-address">
      <span className="address-dots"><i /><i /><i /></span>
      <span><ShieldCheck size={11} />ваша-идея.local</span>
      <button aria-label="Перезапустить предпросмотр" onClick={onRun} className="icon-button"><RotateCcw size={13} /></button>
    </div>
    <div className="iframe-container">
      {runtime.document && <iframe key={runtime.document} ref={runtime.frameRef} title="Изолированный результат программы" sandbox="allow-scripts" referrerPolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" srcDoc={runtime.document} />}
    </div>
    <div className="console-panel">
      <div className="console-title"><span><Terminal size={14} />Консоль</span><span>{runtime.logs.length ? `${runtime.logs.length} сообщ.` : 'Готова к работе'}</span></div>
      <div className="console-output" role="log" aria-label="Консоль программы">
        {runtime.logs.length ? runtime.logs.map((entry, index) => <div key={index} className={`console-entry console-${entry.level}`}><span>{entry.level === 'error' ? '×' : '›'}</span><code>{entry.message}</code></div>) : <p><span>›</span>Вывод console.log появится здесь.</p>}
      </div>
    </div>
    {runtime.results.length > 0 && <div className={`test-feedback ${success ? 'test-success' : ''}`} aria-live="polite">
      <h3>{success ? <CheckCheck size={18} /> : <CircleAlert size={18} />}{success ? 'Получилось. Отличная работа!' : 'Ещё немного — и получится.'}</h3>
      <p>{success ? saveMessage : `Пройдено ${runtime.results.filter((result) => result.passed).length} из ${runtime.results.length} проверок. Вот что можно улучшить:`}</p>
      <ul>{runtime.results.map((result) => <li key={result.id} className={result.passed ? 'passed' : 'failed'}>{result.passed ? <Check size={14} /> : <X size={14} />}<span>{result.message}</span></li>)}</ul>
      {success && <Button onClick={() => { window.location.hash = next ? `/learn/${next.id}` : '/progress'; }}>{next ? 'Следующее занятие' : 'Посмотреть мой прогресс'}<ArrowRight size={15} /></Button>}
    </div>}
  </section>;
}
