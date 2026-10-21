const send = globalThis.postMessage.bind(globalThis);
let started = false;

globalThis.onmessage = async ({ data }) => {
  if (started) return;
  started = true;
  const { assets, code } = data;
  const urls = [];
  const blobUrl = (source, type) => {
    const url = URL.createObjectURL(new Blob([source], { type }));
    urls.push(url);
    return url;
  };
  let stdout = '';
  let stderr = '';
  let outputBytes = 0;
  let limited = false;
  const limit = 65536;
  const capture = (channel) => {
    const decoder = new TextDecoder();
    return (buffer) => {
      const remaining = Math.max(0, limit - outputBytes);
      const text = decoder.decode(buffer.subarray(0, remaining), { stream: true });
      if (channel === 'stdout') stdout += text;
      else stderr += text;
      outputBytes += buffer.length;
      if (outputBytes > limit) limited = true;
      return buffer.length;
    };
  };
  try {
    const loaderUrl = blobUrl(assets.loaderSource, 'text/javascript');
    const moduleUrl = blobUrl(assets.moduleSource, 'text/javascript');
    const stdlibUrl = blobUrl(assets.stdlib, 'application/zip');
    const wasmUrl = blobUrl(assets.wasm, 'application/wasm');
    const fetchBlob = globalThis.fetch.bind(globalThis);
    globalThis.fetch = (resource, options) => {
      const url = resource instanceof Request ? resource.url : String(resource);
      return fetchBlob(url === 'https://runtime.invalid/pyodide.asm.wasm' ? wasmUrl : resource, options);
    };
    const { loadPyodide } = await import(loaderUrl);
    const { default: createModule } = await import(moduleUrl);
    const python = await loadPyodide({
      indexURL: 'https://runtime.invalid/',
      createPyodideModule: createModule,
      stdLibURL: stdlibUrl,
      lockFileContents: assets.lockFile,
      enableRunUntilComplete: false,
      stdout: () => {},
      stderr: () => {},
    });
    python.setStdin({ error: true });
    python.setStdout({ write: capture('stdout') });
    python.setStderr({ write: capture('stderr') });
    send({ kind: 'running' });
    try {
      const result = await python.runPythonAsync(code, { filename: 'main.py' });
      result?.destroy?.();
      await python.runPythonAsync('import sys\nsys.stdout.flush()\nsys.stderr.flush()');
      send({ kind: 'result', stdout, stderr, error: limited ? 'Вывод превысил 64 КиБ. Сократите количество печатаемого текста.' : undefined });
    } catch (error) {
      send({ kind: 'result', stdout, stderr, error: String(error).slice(0, 8192) });
    }
  } catch (error) {
    send({ kind: 'load-error', error: String(error).slice(0, 8192) });
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
};
