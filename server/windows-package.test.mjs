import {describe,it,expect} from 'vitest';
import {runtimeSources,runtimePackages} from '../scripts/native/build-windows.mjs';

const fixture=()=>new Map(Object.entries({
 'server/windows.mjs':`import './child.mjs'; await import('./lazy.mjs'); import mail from 'nodemailer'; import fs from 'node:fs'; const example="import './missing.mjs'";`,
 'server/child.mjs':'export const child=1;',
 'server/lazy.mjs':"import '@scope/package/subpath';",
 'package.json':'{}',
 'scripts/native/extract-runtime.ps1':'# runtime extraction',
}).map(([name,value])=>[name,Buffer.from(value)]));

describe('Windows runtime packaging',()=>{
 it('includes literal dynamic imports and ignores example source strings',()=>{
  const files=runtimeSources(fixture());
  expect([...files.keys()]).toContain('server/lazy.mjs');
  expect([...files.keys()]).not.toContain('server/missing.mjs');
  expect(runtimePackages(files).sort()).toEqual(['@scope/package','nodemailer']);
 });
 it('rejects missing first-party dependencies',()=>{
  const files=fixture();files.delete('server/child.mjs');
  expect(()=>runtimeSources(files)).toThrow('Missing packaged dependency: server/child.mjs');
 });
});
