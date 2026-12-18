import { t } from '../i18n/locale';
import type { runBrowserScript } from './browser-script';

export type WasiLanguage = 'lua' | 'php' | 'ruby';
export const isWasiLanguage = (id: string): id is WasiLanguage =>
  id === 'lua' || id === 'php' || id === 'ruby';

export function runWasiProgram(language: WasiLanguage, source: string, stdin: string, signal: AbortSignal):
  ReturnType<typeof runBrowserScript> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./wasi.worker.ts', import.meta.url), {type:'module'});
    const dispose = () => {
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    const abort = () => { dispose(); reject(signal.reason); };
    const unavailable = () => { dispose(); reject(new Error(t('Исполнитель не подключён'))); };
    // Fetch and compile only the selected interpreter. Execution has its own deadline.
    let timer = setTimeout(unavailable, 30000);
    signal.addEventListener('abort', abort, {once:true});
    worker.onerror = unavailable;
    worker.onmessageerror = unavailable;
    worker.onmessage = ({data}) => {
      if (data === 'ready') {
        clearTimeout(timer);
        timer = setTimeout(() => {
          dispose();
          resolve({status:'timeout', stdout:'', stderr:''});
        }, 4000);
        worker.postMessage({source, stdin});
      } else if (data === 'unavailable') unavailable();
      else {
        dispose();
        resolve(data);
      }
    };
    worker.postMessage(language);
  });
}
