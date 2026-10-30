import type { ConsoleExecution, ExecutionPhase, ExecutionSession } from '../contracts';
import { pythonSandboxDocument } from './sandbox';
import workerSource from './worker.js?raw';
import { pythonRunOptions, type PythonRunOptions } from './project-options';
import { executionCatalog, executeOnServer } from '../server-execution';

export const PYTHON_RUN_TIMEOUT = 10000;
export const PYTHON_LOAD_TIMEOUT = 60000;

class BrowserPythonSession implements ExecutionSession<string, ConsoleExecution> {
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
let checkedAt=0,serverReady=false;
export class PythonSession implements ExecutionSession<string,ConsoleExecution>{
  private browser=new BrowserPythonSession();
  private active:AbortController|null=null;
  private phase:((phase:ExecutionPhase)=>void)|undefined;
  stop=()=>{const active=this.active;this.active=null;active?.abort();this.browser.stop();if(active)this.phase?.('stopped');this.phase=undefined;};
  dispose=()=>this.stop();
  run=async(code:string,onPhase:(phase:ExecutionPhase)=>void,options:PythonRunOptions={}):Promise<ConsoleExecution>=>{
    this.stop();const controller=new AbortController();this.active=controller;this.phase=onPhase;const started=performance.now();
    const input=pythonRunOptions(options);onPhase('loading');
    try{
      if(typeof navigator!=='undefined'&&navigator.onLine===false)serverReady=false;
      else if(Date.now()-checkedAt>30000){
        try{const catalog=await executionCatalog(AbortSignal.any([controller.signal,AbortSignal.timeout(3000)]));serverReady=Boolean(catalog.languages.find(item=>item.id==='python')?.available);checkedAt=Date.now();}
        catch{controller.signal.throwIfAborted();serverReady=false;checkedAt=Date.now();}
      }
      controller.signal.throwIfAborted();
      if(!serverReady){const output=await this.browser.run(code,onPhase,input);return {...output,backend:'browser'};}
      onPhase('running');
      const deadline=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]),entry=input.filename??'main.py';
      const source=input.internalAsync ? 'import ast as __cp_ast, asyncio as __cp_asyncio\n__cp_asyncio.run(eval(compile('+JSON.stringify(code)+', '+JSON.stringify(entry)+', "exec", flags=__cp_ast.PyCF_ALLOW_TOP_LEVEL_AWAIT), {"__name__":"__main__"}))' : code;
      const result=await executeOnServer({language:'python',entry,files:{...input.files,[entry]:source},folders:input.folders,stdin:input.stdin??''},deadline);
      const status=result.status==='success'?'success':result.status==='timeout'?'timeout':result.status==='canceled'?'stopped':'error';
      if(this.active===controller)onPhase(status);
      return {backend:'server',status,stdout:result.stdout,stderr:result.stderr,...(status==='success'?{}:{error:result.stderr||result.status}),durationMs:Math.round(performance.now()-started)};
    }catch(error){
      const status=controller.signal.aborted?'stopped':'error';if(this.active===controller)onPhase(status);
      return {backend:'server',status,stdout:'',stderr:'',error:controller.signal.aborted?'Выполнение остановлено':(error as Error).message,durationMs:Math.round(performance.now()-started)};
    }finally{if(this.active===controller){this.active=null;this.phase=undefined;}}
  };
}
