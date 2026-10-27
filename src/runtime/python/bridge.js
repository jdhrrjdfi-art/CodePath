let connected = false;

addEventListener('message', (event) => {
  if (connected || event.source !== parent || event.data?.kind !== 'connect' || !event.ports[0]) return;
  connected = true;
  const port = event.ports[0];
  let worker;
  let url;
  port.onmessage = ({ data }) => {
    if (data?.kind === 'stop') {
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      port.postMessage({ kind: 'disposed' });
      port.close();
    } else if (data?.kind === 'run' && !worker) {
      try {
        url = URL.createObjectURL(new Blob([data.workerSource], { type: 'text/javascript' }));
        worker = new Worker(url, { name: 'codepath-python' });
        worker.onmessage = ({ data: result }) => {
          if (!['running', 'result', 'load-error'].includes(result?.kind)) return;
          port.postMessage({
            kind: result.kind,
            stdout: typeof result.stdout === 'string' ? result.stdout.slice(0, 65536) : '',
            stderr: typeof result.stderr === 'string' ? result.stderr.slice(0, 65536) : '',
            error: typeof result.error === 'string' ? result.error.slice(0, 8192) : undefined,
          });
        };
        worker.onerror = (error) => {
          error.preventDefault();
          port.postMessage({ kind: 'load-error', error: 'Не удалось запустить Python. ' + (error.message || 'Проверьте поддержку WebAssembly и Worker.') });
        };
        worker.postMessage({ assets: data.assets, code: data.code, options: data.options });
      } catch {
        port.postMessage({ kind: 'load-error', error: 'Браузер не смог создать изолированный исполнитель Python.' });
      }
    }
  };
  port.postMessage({ kind: 'connected' });
});
