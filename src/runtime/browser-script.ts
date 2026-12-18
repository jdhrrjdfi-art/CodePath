// Run exercises in a disposable worker inside an opaque-origin frame. No app
// credentials, DOM, same-origin storage or network access are needed here.
export function runBrowserScript(source: string, stdin: string, signal: AbortSignal) {
  return new Promise<{stdout: string; stderr: string; status: 'success'|'error'|'timeout'|'output-limit'}>((resolve, reject) => {
    signal.throwIfAborted();
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.sandbox.add('allow-scripts');
    const nonce = crypto.randomUUID();
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      signal.removeEventListener('abort', abort);
      frame.remove();
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    const timer = setTimeout(() => {
      cleanup();
      resolve({stdout:'',stderr:'',status:'timeout'});
    }, 4000);
    function receive(event: MessageEvent) {
      if(event.source !== frame.contentWindow || event.origin !== 'null') return;
      const {status,stdout,stderr} = event.data ?? {};
      if (!['success','error','output-limit'].includes(status) ||
          typeof stdout !== 'string' || typeof stderr !== 'string') return;
      cleanup();
      resolve({status, stdout:stdout.slice(0,32000), stderr:stderr.slice(0,2000)});
    }
    window.addEventListener('message', receive);
    signal.addEventListener('abort', abort, {once:true});
    frame.onload = () => frame.contentWindow?.postMessage({source,stdin}, '*');
    frame.srcdoc = `<!doctype html><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
      <script nonce="${nonce}">
      addEventListener('message', event => {
        if(event.source !== parent) return;
        const {source,stdin}=event.data;
        const prelude = ${JSON.stringify(`
          (() => {
            const send = postMessage.bind(self);
            let remaining = 32000;
            const log = (...args) => {
              const line = args.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join(' ') + '\\n';
              remaining -= line.length;
              if (remaining < 0) { send({limit:true}); throw Error('Output limit'); }
              send({line});
            };
            console.log = console.warn = console.info = console.error = log;
          })();
        `)};
        const script = prelude + 'const stdin = ' + JSON.stringify(stdin) + ';\\n(async()=>{\\n' +
          source + '\\n})().then(()=>postMessage({done:true}),err=>postMessage({error:String(err)}));';
        const url = URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
        const worker = new Worker(url);
        URL.revokeObjectURL(url);
        let stdout = '';
        const finish = (status,stderr='') => {
          worker.terminate();
          parent.postMessage({status,stdout,stderr},'*');
        };
        worker.onerror = event => finish('error',event.message);
        worker.onmessage = ({data}) => {
          if(data?.limit) finish('output-limit');
          else if(typeof data?.error==='string') finish('error',data.error.slice(0,2000));
          else if(data?.done) finish('success');
          else if(typeof data?.line==='string') {
            if(stdout.length + data.line.length > 32000) finish('output-limit');
            else stdout += data.line;
          }
        };
      },{once:true});
      </script>`;
    document.body.append(frame);
  });
}
