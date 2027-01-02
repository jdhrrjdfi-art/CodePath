import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const csc = path.join(process.env.SystemRoot ?? 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const launcher = fileURLToPath(new URL('../scripts/native/Launcher.cs', import.meta.url));
const probeSource = [
  'using System;',
  'internal static class InstanceProbe {',
  '  public static int Main(string[] args) {',
  '    using (var guard = InteractiveInstance.TryOpen(args[0], args[1])) {',
  '      if (guard == null) return 2;',
  '      if (args.Length == 3) { Console.WriteLine("held"); Console.Out.Flush(); Console.ReadLine(); }',
  '      return 0;',
  '    }',
  '  }',
  '}'
].join('\n');

it.skipIf(process.platform !== 'win32' || !existsSync(csc))('one interactive launcher owns the runtime per build and Windows profile', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'codepath-launcher-instance-'));
  const harness = path.join(dir, 'probe.cs'), executable = path.join(dir, 'probe.exe');
  const profile = path.join(dir, 'fake-profile'), build = 'synthetic-build';
  let owner, closed, lineReader;
  try {
    await writeFile(harness, probeSource);
    const compile = spawnSync(csc, ['/nologo','/target:exe','/main:InstanceProbe','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll','/out:'+executable,launcher,harness], { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 15000 });
    expect(compile.status, compile.stderr || compile.stdout).toBe(0);
    const attempt = (revision, folder) => spawnSync(executable,[revision,folder], { cwd: dir, windowsHide: true, timeout: 5000 }).status;
    owner = spawn(executable,[build,profile,'hold'], { cwd: dir, stdio:['pipe','pipe','ignore'], windowsHide: true });
    closed = once(owner,'close');
    lineReader = createInterface({ input:owner.stdout });
    expect((await once(lineReader,'line',{signal:AbortSignal.timeout(5000)}))[0]).toBe('held');
    expect(attempt(build,profile)).toBe(2);
    expect(attempt(build,profile.toUpperCase()+path.sep)).toBe(2);
    expect(attempt(build+'-other',profile)).toBe(0);
    expect(attempt(build,profile+'-other')).toBe(0);
    owner.stdin.end('\n');
    expect((await closed)[0]).toBe(0);
    expect(attempt(build,profile)).toBe(0);
  } finally {
    lineReader?.close();
    if (owner && owner.exitCode === null && owner.signalCode === null) owner.kill();
    if (closed) await closed;
    await rm(dir,{recursive:true,force:true});
  }
},30000);