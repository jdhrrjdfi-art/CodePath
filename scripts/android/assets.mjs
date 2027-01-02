import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const androidOrigin = 'https://appassets.androidplatform.net';
export const androidApkName = 'codepath.apk';
export const offlineTutorStatus = { available: false, configured: false, session: null, providerKind: null, engine: null, state: 'bundle-missing' };
const extensions = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg', '.png', '.ico', '.woff', '.woff2', '.ttf', '.wasm', '.zip']);
export function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
export function androidHtml(html) {
  if (!/<html\b/i.test(html) || /data-platform\s*=/i.test(html)) throw new Error('Expected unmodified production HTML.');
  return html.replace(/<html\b/i, '<html data-platform="android-preview"');
}
export async function prepareAndroidAssets(distRoot, outputRoot, projectRoot) {
  distRoot = path.resolve(distRoot); outputRoot = path.resolve(outputRoot);
  if (distRoot === outputRoot || outputRoot.startsWith(distRoot + path.sep)) throw new Error('Use a new output outside dist.');
  await mkdir(outputRoot);
  const files = [];
  async function put(relative, bytes) {
    const destination = path.join(outputRoot, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' });
    files.push({ path: relative.replaceAll('\\', '/'), bytes: bytes.length, sha256: sha256(bytes) });
  }
  async function visit(relative = '') {
    const source = path.join(distRoot, relative), info = await lstat(source);
    if (info.isSymbolicLink()) throw new Error('Symlink not allowed in packaged assets.');
    if (info.isDirectory()) {
      for (const name of (await readdir(source)).sort()) await visit(path.join(relative, name));
      return;
    }
    const name = path.basename(relative);
    // These root files configure the public website and have no role in the offline WebView.
    if (info.isFile() && ['_headers', 'sitemap.xml', 'robots.txt'].includes(relative)) return;
    if (!info.isFile() || !extensions.has(path.extname(name)) || /^(\.env|local\.properties)/i.test(name) || /\.(map|gguf|apk|keystore)$/i.test(name)) throw new Error('Unreviewed APK asset: ' + relative);
    if (info.size > 16 * 1024 * 1024) throw new Error('Oversized APK asset: ' + relative);
    if (name.endsWith('.zip') && !/^python_stdlib-[\w-]+\.zip$/.test(name)) throw new Error('Unexpected archive in APK assets.');
    let bytes = await readFile(source);
    if (relative === 'index.html') bytes = Buffer.from(androidHtml(bytes.toString('utf8')));
    await put(relative, bytes);
  }
  await visit();
  if (!files.some(file => file.path === 'index.html') || !files.some(file => file.path.endsWith('.wasm')) || !files.some(file => /python_stdlib-.*\.zip$/.test(file.path))) throw new Error('Production bundle is missing the app or real Python assets.');
  if (projectRoot) {
    for (const name of ['react', 'react-dom', 'scheduler', 'lucide-react', 'monaco-editor', '@monaco-editor/react', '@monaco-editor/loader', 'pyodide', 'dompurify', 'tailwindcss']) {
      const directory = path.join(projectRoot, 'node_modules', name);
      for (const file of (await readdir(directory)).filter(file => /^(LICENSE|COPYING|COPYRIGHT|NOTICE|ThirdPartyNotices)([.-]|$)/i.test(file))) {
        if ((await lstat(path.join(directory, file))).isFile()) await put('licenses/' + name.replaceAll('/', '-') + '-' + file, await readFile(path.join(directory, file)));
      }
    }
    await put('licenses/CodePath-LICENSE.txt', await readFile(path.join(projectRoot, 'LICENSE')));
  }
  const manifest = { version: 1, origin: androidOrigin, platform: 'android-preview', localAi: false, networkAccess: false, files };
  await writeFile(path.join(outputRoot, 'android-assets.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  return manifest;
}
