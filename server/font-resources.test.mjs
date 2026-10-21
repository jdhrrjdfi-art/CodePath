import { expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
it('bundles the real pinned font and its redistribution license instead of relying on an installed font', async () => {
  const font = await readFile(new URL('../public/fonts/JetBrainsMono-Regular.woff2', import.meta.url));
  const license = await readFile(new URL('../public/fonts/JetBrainsMono-OFL.txt', import.meta.url), 'utf8');
  expect(font.length).toBe(92380); expect(createHash('sha256').update(font).digest('hex')).toBe('f1a7a03672cdd494ce0d5543fac6e4360fe22403c6de297fdc2e55a815f7baff');
  expect(license).toContain('SIL OPEN FONT LICENSE'); expect(license).toContain('1.1');
});

it('ships all original Cyrillic interface fonts with pinned bytes and their own OFL notices', async () => {
  const metadata = JSON.parse(await readFile(new URL('../public/fonts/INTERFACE_FONTS.json', import.meta.url), 'utf8'));
  expect(metadata.fonts).toHaveLength(3);
  for (const entry of metadata.fonts) {
    const data = await readFile(new URL('../public/fonts/' + entry.file, import.meta.url));
    expect(data.length).toBe(entry.bytes);
    expect(createHash('sha256').update(data).digest('hex')).toBe(entry.sha256);
    const notice = await readFile(new URL('../public/fonts/' + entry.license, import.meta.url), 'utf8');
    expect(notice).toContain('SIL OPEN FONT LICENSE');
    expect(notice).toContain('1.1');
  }
});
