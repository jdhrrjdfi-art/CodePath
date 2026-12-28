import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { rolldown } from 'rolldown';

export const baseId = '9201f3bb-128a-4bcc-8e21-e575976aaa4c';
const baseSha = '1e300d613d16712b9f6a57bb5c7ce7463f307e45';

// Read the public handler's dependency graph directly from Git, without switching the working tree.
const stablePrefix = 'stable-git:';
export async function releaseBundle(base, candidate, files, invitations, contentType) {
  if (base.id !== baseId || base.deployment_trigger.metadata.commit_hash !== baseSha ||
      !base.files?.['/index.html'] || !candidate['/version.json'] || !candidate['/index.html']) {
    throw Error('Unexpected public or candidate version');
  }
  if (!invitations || Object.entries(invitations).some(([id, options]) =>
    !/^[a-f0-9]{64}$/.test(id) || !Number.isSafeInteger(options.until) ||
    !Number.isSafeInteger(options.seconds) || options.seconds < 1 || options.seconds > 90*86400)) {
    throw Error('Expected only invitation digests and lifetimes');
  }
  const manifest = {...base.files};
  const mount = '/cp-internal/'+randomBytes(20).toString('hex')+'/';
  const assets = {};
  const upload = [];
  for (const file of files) {
    const name = '/'+file.path, key = candidate[name];
    if (!key || !/^[0-9a-f]{32}$/.test(key)) throw Error('Invalid asset hash');
    if (manifest[name] === key) continue;
    // File-like internal names avoid Pages HTML redirects. Preserve the original MIME type.
    const dest = mount + key + '.bin';
    assets[name] = [dest,contentType(file.path)];
    manifest[dest] = key;
    upload.push({...file,key});
  }
  if (!assets['/index.html'] || !assets['/version.json']) throw Error('Missing versioned application');
  const client = readFileSync(new URL('../../workers/release-client.js',import.meta.url),'utf8');
  const entry = `import stable from 'stable-git:workers/pages-entry.mjs';
    import latest from './workers/pages-entry.mjs';
    import {channel} from './workers/release-channel.mjs';
    export default channel({stable,latest,client:${JSON.stringify(client)},assets:${JSON.stringify(assets)},invitations:${JSON.stringify(invitations)}});`;
  const bundle = await rolldown({
    input:'release-entry',platform:'browser',external:['node:crypto'],
    plugins:[{
      name:'release-inputs',
      resolveId(id, importer) {
        if(id==='release-entry' || id.startsWith(stablePrefix)) return id;
        if(importer==='release-entry') return path.resolve(id);
        if(importer?.startsWith(stablePrefix) && id.startsWith('.')) {
          const file = path.posix.join(path.posix.dirname(importer.slice(stablePrefix.length)),id);
          if (file.startsWith('../')) throw Error('Unexpected source path');
          return stablePrefix + file;
        }
      },
      load(id) {
        if(id==='release-entry') return entry;
        if(id.startsWith(stablePrefix)) return execFileSync('git',['show',baseSha+':'+id.slice(stablePrefix.length)],{
          encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024
        });
      }
    }]
  });
  try {
    const {output} = await bundle.generate({format:'esm',codeSplitting:false});
    if (output.length !== 1 || output[0].type !== 'chunk') throw Error('Expected one Pages module');
    return {manifest,upload,bytes:Buffer.from(output[0].code)};
  } finally {await bundle.close()}
}
