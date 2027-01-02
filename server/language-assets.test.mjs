import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

it('ships 22 reviewed local, pinned and licensed language marks without active SVG content', async () => {
  const manifest = JSON.parse(await readFile('public/language-icons/SOURCES.json', 'utf8'));
  expect(manifest.files).toHaveLength(22); expect(manifest.license).toBe('MIT');
  expect(new Set(manifest.files.map(item => item.file)).size).toBe(22);
  for (const item of manifest.files) {
    const bytes = await readFile('public/language-icons/' + item.file), text = bytes.toString('utf8');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.sha256);
    expect(item.source).toContain(manifest.commit);
    expect(item.upstreamSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(text).not.toMatch(/<script|<foreignObject|\bon\w+\s*=|javascript:|(?:href|src)\s*=\s*["'](?:https?:|data:)/i);
    expect(text).toContain('<svg');
  }
  expect(await readFile('public/language-icons/LICENSE.txt', 'utf8')).toContain('MIT');
  expect(await readFile('public/language-icons/NOTICE.txt', 'utf8')).toContain('no endorsement');
});

it('uses a distinct CP mark and neutral native accents without changing update identity', async () => {
  const style = await readFile('android/app/src/main/res/values/styles.xml', 'utf8');
  const foreground = await readFile('android/app/src/main/res/drawable/ic_foreground.xml', 'utf8');
  const ui = await readFile('src/components/ui.tsx', 'utf8');
  expect(style).toContain('<item name="android:colorAccent">#808080</item>');
  expect(style).not.toMatch(/C1EC87|121610/i);
  // In-app artwork can follow the accent independently of the launcher.
  expect(ui).toMatch(/<path d="M24 21[^"]*" stroke="var\(--emblem-text, var\(--text\)\)"/);
  expect(ui).toMatch(/<path d="M30 46V21[^"]*" stroke=\{accentPath \? 'var\(--accent\)' : 'var\(--emblem-ink, var\(--accent\)\)'\}/);
  expect(ui).toContain("brand-accent-path");
  const resource = name => readFile('android/app/src/main/res/' + name + '.xml', 'utf8');
  const monochrome = await resource('drawable/ic_monochrome');
  const adaptive = await resource('mipmap-anydpi/ic_launcher');
  const favicon = await readFile('public/favicon.svg', 'utf8');
  const path = favicon.match(/<path [^>]* d="([^"]+)"/)?.[1];
  expect(path).toMatch(/^M48.3 31 .*69.24 55.76Z$/);
  expect(favicon).toContain('id="thread"');
  for (const layer of [foreground, monochrome]) {
    expect(layer).toContain('android:pathData="' + path + '"');
    expect(layer.match(/<path /g)).toHaveLength(1);
    expect(layer).toContain('android:fillType="evenOdd"');
    expect(layer).toContain('android:viewportWidth="180"');
    expect(layer).toContain('android:translateX="30" android:translateY="30"');
  }
  expect(monochrome).not.toContain('gradient');
  expect(monochrome).toContain('android:fillColor="#FFFFFF"');
  const stops = [...favicon.matchAll(/offset="([^"]+)" stop-color="([^"]+)"/g)];
  expect(stops).toHaveLength(4);
  for (const [,offset,color] of stops) expect(foreground).toContain('android:offset="' + offset + '" android:color="' + color + '"');
  expect(adaptive).toContain('<background android:drawable="@color/launcher_background"');
  expect(adaptive).toContain('<foreground android:drawable="@drawable/ic_foreground"');
  expect(adaptive).toContain('<monochrome android:drawable="@drawable/ic_monochrome"');
  expect(await resource('values-night/launcher_colors')).toContain('name="launcher_background">#000000');
  expect(await resource('values-v31/launcher_colors')).toContain('@android:color/system_neutral1_900');
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  expect(manifest).toContain('android:icon="@mipmap/ic_launcher"');
  expect(manifest).not.toContain('<activity-alias');
  expect(manifest.match(/android.intent.category.LAUNCHER/g)).toHaveLength(1);
  expect(await readFile('android/app/build.gradle', 'utf8')).toContain("applicationId 'dev.codepath.ai.preview'");
});
