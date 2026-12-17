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
  // The web P follows the selected accent unless an emblem ink is defined.
  // Keep testing the actual C/P paths; Android's pinned blue remains below.
  expect(ui).toMatch(/<path d="M24 21[^"]*" stroke="var\(--emblem-text, var\(--text\)\)"/);
  expect(ui).toMatch(/<path d="M30 46V21[^"]*" stroke=\{accentPath \? 'var\(--accent\)' : 'var\(--emblem-ink, var\(--accent\)\)'\}/);
  expect(ui).toContain("brand-accent-path");
  expect(foreground).toMatch(/android:strokeColor="#69BAFF"[^>]+android:pathData="M56,71 L56,43/);
  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  expect(manifest.match(/<activity-alias /g)).toHaveLength(18);
  expect(manifest).toContain('android:name=".LauncherSageDark"');
  expect(await readFile('android/app/build.gradle', 'utf8')).toContain("applicationId 'dev.codepath.ai.preview'");
});
