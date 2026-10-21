import bridgeSource from './bridge.js?raw';

export const pythonCsp = "default-src 'none'; script-src 'unsafe-eval' 'wasm-unsafe-eval' blob:; connect-src blob:; worker-src blob:; child-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

export function pythonSandboxDocument(nonce: string) {
  const policy = pythonCsp.replace('script-src ', "script-src 'nonce-" + nonce + "' ");
  return '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' + policy + '"></head><body><script nonce="' + nonce + '">' + bridgeSource.replace(/<\/script/gi, '<\\/script') + '</script></body></html>';
}
