const send = globalThis.postMessage.bind(globalThis);
let started = false;

globalThis.onmessage = async ({ data }) => {
  if (started) return;
  started = true;
  const { assets, code, options = {} } = data;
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
    const root = '/codepath-project';
    python.FS.mkdirTree(root);
    for (const folder of options.folders ?? []) python.FS.mkdirTree(root + '/' + folder);
    for (const [path, source] of Object.entries(options.files ?? {})) {
      const fullPath = root + '/' + path;
      python.FS.mkdirTree(fullPath.slice(0, fullPath.lastIndexOf('/')));
      python.FS.writeFile(fullPath, source);
    }
    python.FS.chdir(root);
    const inputText = (options.stdin ?? '').replace(/\r\n?/g, '\n');
    const lines = inputText ? inputText.split('\n') : [];
    if (inputText.endsWith('\n')) lines.pop();
    let inputIndex = 0;
    python.setStdin({ stdin: () => inputIndex < lines.length ? lines[inputIndex++] : null });
    python.runPython('import sys\nsys.path.insert(0, "/codepath-project")');
    python.setStdout({ write: capture('stdout') });
    python.setStderr({ write: capture('stderr') });
    python.globals.set('__file__', options.filename ?? 'main.py');
    python.globals.set('__name__', '__main__');
    python.globals.set('__codepath_entry_parent', (options.filename ?? 'main.py').split('/').slice(0, -1).join('/'));
    python.runPython('sys.path.insert(0, "/codepath-project/" + __codepath_entry_parent)');
    send({ kind: 'running' });
    try {
      const result = await python.runPythonAsync(code, { filename: options.filename ?? 'main.py' });
      result?.destroy?.();
      await python.runPythonAsync('import sys\nsys.stdout.flush()\nsys.stderr.flush()');
      send({ kind: 'result', stdout, stderr, error: limited ? 'Вывод превысил 64 КиБ. Сократите количество печатаемого текста.' : undefined });
    } catch (error) {
      try { python.runPython('import sys\nsys.stdout.flush()\nsys.stderr.flush()'); } catch { /* Keep the original program error. */ }
      send({ kind: 'result', stdout, stderr, error: String(error).slice(0, 8192) });
    }
  } catch (error) {
    send({ kind: 'load-error', error: String(error).slice(0, 8192) });
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
};
