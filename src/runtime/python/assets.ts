import loaderSource from 'pyodide/pyodide.mjs?raw';
import moduleSource from 'pyodide/pyodide.asm.mjs?raw';
import lockFile from 'pyodide/pyodide-lock.json?raw';
import wasmUrl from 'pyodide/pyodide.asm.wasm?url';
import stdlibUrl from 'pyodide/python_stdlib.zip?url';

export interface PythonAssets {
  loaderSource: string;
  moduleSource: string;
  lockFile: string;
  wasm: ArrayBuffer;
  stdlib: ArrayBuffer;
}

let cached: PythonAssets | undefined;

export async function loadPythonAssets(signal: AbortSignal): Promise<PythonAssets> {
  if (cached) return cached;
  const [wasm, stdlib] = await Promise.all([wasmUrl, stdlibUrl].map(async (url) => {
    const response = await fetch(url, { signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Не удалось загрузить файлы Python. Повторите запуск.');
    return response.arrayBuffer();
  }));
  signal.throwIfAborted();
  cached = { loaderSource, moduleSource, lockFile, wasm, stdlib };
  return cached;
}
