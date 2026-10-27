import type { ConsoleExecution, ExecutionPhase, ExecutionSession } from '../contracts';
import { pythonSandboxDocument } from './sandbox';
import workerSource from './worker.js?raw';
import { pythonRunOptions, type PythonRunOptions } from './project-options';

export const PYTHON_RUN_TIMEOUT = 10000;
export const PYTHON_LOAD_TIMEOUT = 60000;

export class PythonSession implements ExecutionSession<string, ConsoleExecution> {
  private finish?: (result: ConsoleExecution) => void;

  stop = () => this.finish?.({ status: 'stopped', stdout: '', stderr: '', error: 'Выполнение остановлено. Следующий запуск начнётся в чистом исполнителе.', durationMs: 0 });
  dispose = () => this.stop();

  run = (code: string, onPhase: (phase: ExecutionPhase) => void, options: PythonRunOptions = {}): Promise<ConsoleExecution> => {
    this.stop();
    const input = pythonRunOptions(options);
    if (code.length > 100000) return Promise.resolve({ status: 'error', stdout: '', stderr: '', error: 'Для этой песочницы код должен быть короче 100 000 символов.', durationMs: 0 });
    return new Promise((resolve) => {
      const started = performance.now();
      const abort = new AbortController();
      const frame = document.createElement('iframe');
      frame.title = 'Изолированный исполнитель Python';
      frame.hidden = true;
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
      const channel = new MessageChannel();
      let finished = false;
      let executing = false;
      let timer: ReturnType<typeof setTimeout>;
      let disposeTimer: ReturnType<typeof setTimeout> | undefined;
      const removeFrame = () => {
        if (disposeTimer) clearTimeout(disposeTimer);
        channel.port1.close();
        channel.port2.close();
        frame.remove();
      };
      const finish = (result: ConsoleExecution) => {
        if (finished) return;
        finished = true;
        abort.abort();
        clearTimeout(timer);
        this.finish = undefined;
        disposeTimer = setTimeout(removeFrame, 1000);
        channel.port1.postMessage({ kind: 'stop' });
        onPhase(result.status);
        resolve({ ...result, durationMs: Math.round(performance.now() - started) });
      };
      this.finish = finish;
      const timeout = (message: string) => finish({ status: 'timeout', stdout: '', stderr: '', error: message, durationMs: 0 });
      timer = setTimeout(() => timeout('Python не загрузился за минуту. Повторите запуск; при необходимости обновите приложение.'), PYTHON_LOAD_TIMEOUT);
      onPhase('loading');
      channel.port1.onmessage = ({ data }) => {
        if (data?.kind === 'disposed') { removeFrame(); return; }
        if (finished) return;
        if (data?.kind === 'connected') {
          void import('./assets').then(({ loadPythonAssets }) => loadPythonAssets(abort.signal)).then((assets) => {
            if (!finished) channel.port1.postMessage({ kind: 'run', assets, code, workerSource, options: input });
          }).catch(() => {
            if (!finished) finish({ status: 'error', stdout: '', stderr: '', error: 'Не удалось загрузить Python. Проверьте соединение и повторите запуск. Если это не помогло, обновите страницу.', durationMs: 0 });
          });
        } else if (data?.kind === 'running') {
          if (executing) return;
          executing = true;
          clearTimeout(timer);
          timer = setTimeout(() => timeout('Выполнение дольше 10 секунд остановлено. Проверьте, завершается ли ваш цикл. Это программный таймаут, не лимит памяти или CPU.'), PYTHON_RUN_TIMEOUT);
          onPhase('running');
        } else if (data?.kind === 'load-error' || data?.kind === 'result') {
          const error = typeof data.error === 'string' ? data.error.slice(0, 8192) : undefined;
          finish({
            status: data.kind === 'load-error' || error ? 'error' : 'success',
            stdout: typeof data.stdout === 'string' ? data.stdout.slice(0, 65536) : '',
            stderr: typeof data.stderr === 'string' ? data.stderr.slice(0, 65536) : '',
            error, durationMs: 0,
          });
        }
      };
      frame.onload = () => { if (!finished) frame.contentWindow?.postMessage({ kind: 'connect' }, '*', [channel.port2]); };
      frame.srcdoc = pythonSandboxDocument(crypto.randomUUID());
      document.body.append(frame);
    });
  };
}
