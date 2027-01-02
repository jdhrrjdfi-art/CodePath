import { ConsoleStdout, File, OpenFile, PreopenDirectory, WASI, wasi } from '@bjorn3/browser_wasi_shim';
import lua from '@antonz/lua-wasi/dist/lua.wasm?url';
import ruby from '@antonz/ruby-wasi/dist/ruby-slim.wasm?url';
import php from '@antonz/php-wasi/dist/php-cgi-slim.wasm?url';
import {limitWasiMemory} from './wasi-memory';
import type {WasiLanguage} from './wasi-runner';

// Only WASI functions reach WebAssembly. No JS bridge, OPFS, environment,
// sockets, host paths or user-selected module URLs are exposed to a guest.
const binaries = {lua, ruby, php};
const outputLimit = new Error('Output limit');
const encoder = new TextEncoder();
const file = (content:string) => new File(encoder.encode(content), {readonly:true});
const phpConsole = `<?php
define('STDIN', fopen('/input.txt','r'));
define('STDOUT', fopen('php://output','w'));
define('STDERR', fopen('php://output','w'));`;

function run(language:WasiLanguage, module:WebAssembly.Module, source:string, stdin:string) {
  const args = language === 'lua' ? ['lua', '-e', source]
    : language === 'ruby' ? ['ruby', '--disable-gems', '/main.rb']
    : ['php', '-n', '-q', '-d', 'html_errors=0', '-d', 'auto_prepend_file=/console.php', '-f', '/main.php'];
  const files = new Map<string,File>();
  if (language === 'ruby') files.set('main.rb', file(source));
  if (language === 'php') {
    // The CGI build lacks CLI stream constants. Keep the submitted script
    // untouched so strict_types and diagnostics keep their original lines.
    files.set('main.php', file(source));
    files.set('input.txt', file(stdin));
    files.set('console.php', file(phpConsole));
  }
  let remaining = 32000;
  const sink = () => {
    const output = new Uint8Array(remaining);
    let position = 0;
    const stream = new ConsoleStdout(chunk => {
      if (chunk.length > remaining) throw outputLimit;
      output.set(chunk, position);
      position += chunk.length;
      remaining -= chunk.length;
    });
    return {stream, text:() => new TextDecoder().decode(output.subarray(0, position))};
  };
  const stdout = sink(), stderr = sink();
  const host = new WASI(args, [], [
    new OpenFile(file(stdin)), stdout.stream, stderr.stream, new PreopenDirectory('/', files),
  ], {debug:false});
  const api = host.wasiImport;
  const open = api.path_open;
  api.path_open = (...args) => {
    if (args[4] & (wasi.OFLAGS_CREAT | wasi.OFLAGS_TRUNC)) return wasi.ERRNO_ROFS;
    if (host.fds.length > 128) return wasi.ERRNO_MFILE;
    return open(...args);
  };
  for (const name of ['path_create_directory','path_rename','path_unlink_file','path_symlink','path_link',
    'path_remove_directory','fd_filestat_set_size','fd_pwrite','fd_renumber']) api[name] = () => wasi.ERRNO_ROFS;
  for (const name of ['sock_accept','sock_recv','sock_send','sock_shutdown']) api[name] = () => wasi.ERRNO_NOSYS;
  const instance = new WebAssembly.Instance(module, {
    wasi_unstable:api, wasi_snapshot_preview1:api,
  } as WebAssembly.Imports);
  let status:'success'|'error'|'output-limit';
  try {
    status = host.start(instance as Parameters<WASI['start']>[0]) === 0 ? 'success' : 'error';
  } catch (error) {
    status = error === outputLimit ? 'output-limit' : 'error';
  }
  postMessage({status, stdout:stdout.text(), stderr:stderr.text()});
}

self.onmessage = async ({data:language}:{data:WasiLanguage}) => {
  try {
    const response = await fetch(binaries[language], {credentials:'omit', mode:'same-origin', redirect:'error'});
    if (!response.ok) throw Error('Runtime unavailable');
    // Pages are 64 KiB each. Ruby starts at ~77 MiB, Lua and PHP fit in 32 MiB.
    const bytes = limitWasiMemory(new Uint8Array(await response.arrayBuffer()), language === 'ruby' ? 2048 : 512);
    const module = await WebAssembly.compile(bytes);
    self.onmessage = ({data}) => run(language, module, data.source, data.stdin);
    postMessage('ready');
  } catch { postMessage('unavailable'); }
};
