import { describe, expect, it } from 'vitest';
import { exampleScreen, newScreenBlock } from '../content/ui-screen-examples.mjs';
import { restorePrivateSources, screenModelContext, screenSpecification, validateScreen, validateScreenRequest, validateScreenResponse } from '../content/ui-screen-contract.mjs';

describe('dynamic screen contract', () => {
  it('keeps web and Python model execution blocks separate while preserving mixed-screen editing', () => {
    const request = { mode: 'create', prompt: 'Обработчик кликов JavaScript', previous: null, includeCode: false, facts: null };
    const web = exampleScreen(); web.blocks = web.blocks.filter((block: any) => ['text','miniapp'].includes(block.type));
    const python = exampleScreen(); python.blocks = python.blocks.filter((block: any) => ['editor','console','tests'].includes(block.type));
    expect(validateScreenResponse(web, request)).toEqual(web);
    expect(() => validateScreenResponse(python, request)).toThrow(expect.objectContaining({ reason: 'screen-runtime' }));
    expect(validateScreenResponse(python, { ...request, prompt: 'Вывод Python' })).toEqual(python);
    expect(() => validateScreenResponse(web, { ...request, prompt: 'Вывод Python' })).toThrow(expect.objectContaining({ reason: 'screen-runtime' }));
    expect(validateScreenResponse(exampleScreen(), { ...request, prompt: 'Сравни Python и JavaScript' })).toEqual(exampleScreen());
    expect(validateScreenResponse(exampleScreen(), { ...request, mode: 'edit' })).toEqual(exampleScreen());
    const types = (input: any) => screenSpecification(input).schema.properties.blocks.items.anyOf.map((block: any) => block.properties.type.enum[0]);
    expect(types(request)).toContain('miniapp');
    expect(types(request)).not.toContain('editor');
    expect(types({ ...request, prompt: 'Вывод Python' })).toContain('editor');
    expect(types({ ...request, prompt: 'Вывод Python' })).not.toContain('miniapp');
    expect(types({ ...request, mode: 'edit' })).toHaveLength(10);
  });
  it('keeps every requested component in a valid usable example', () => {
    const spec = validateScreen(exampleScreen());
    expect(new Set(spec.blocks.map((block: any) => block.type)).size).toBe(10);
    const consoleBlock = spec.blocks.find((block: any) => block.type === 'console');
    expect(spec.blocks.find((block: any) => block.id === consoleBlock.target).type).toBe('editor');
  });
  it('rejects invented components, duplicate ids, broken references and invalid quiz/chart data', () => {
    for (const change of [
      (spec: any) => { spec.blocks[0].type = 'script'; },
      (spec: any) => { spec.blocks[1].id = spec.blocks[0].id; },
      (spec: any) => { spec.blocks[2].target = 'intro'; },
      (spec: any) => { spec.blocks.find((block: any) => block.type === 'chart').values = [1]; },
      (spec: any) => { spec.blocks.find((block: any) => block.type === 'quiz').values = [99]; },
      (spec: any) => { spec.blocks[0].code = 'steal()'; },
      (spec: any) => { spec.blocks[0].text = 'x'.repeat(3001); },
      (spec: any) => { spec.blocks[0].onClick = 'fetch()'; },
    ]) {
      const spec = exampleScreen(); change(spec); expect(() => validateScreen(spec)).toThrow();
    }
  });
  it('withholds template sources without code-sharing consent and restores private originals after a metadata edit', () => {
    const previous = exampleScreen();
    const metadata = screenModelContext(previous);
    expect(metadata.blocks.every((block: any) => !block.code && !block.markup && !block.style)).toBe(true);
    const request = validateScreenRequest({ mode: 'edit', prompt: 'Сделай одну колонку', previous: metadata, includeCode: false, facts: null });
    const next = { ...metadata, layout: 'focus' };
    validateScreenResponse(next, request);
    const restored = restorePrivateSources(next, previous, false);
    expect(restored.layout).toBe('focus');
    expect(restored.blocks).toEqual(previous.blocks);
    expect(() => validateScreenRequest({ mode: 'edit', prompt: 'Edit', previous, includeCode: false, facts: null })).toThrow();
  });
  it('accepts only actual bounded adaptation facts and requires an interactive app for app generation', () => {
    const request = { mode: 'adapt', prompt: 'Помоги с ошибками', previous: screenModelContext(exampleScreen()), includeCode: false, facts: { checks: 3, passed: 1, failed: 2, quizMatches: 9 } };
    expect(validateScreenRequest(request).facts).toEqual(request.facts);
    expect(() => validateScreenRequest({ ...request, facts: { ...request.facts, checks: 4 } })).toThrow();
    expect(() => validateScreenRequest({ ...request, facts: null })).toThrow();
    expect(() => validateScreenResponse({ ...exampleScreen(), blocks: [newScreenBlock('text', 'intro')] }, { mode: 'miniapp' })).toThrow();
    const inert = exampleScreen(); inert.blocks.find((block: any) => block.type === 'miniapp')!.code = '';
    expect(() => validateScreenResponse(inert, { mode: 'miniapp' })).toThrow();
    const inline = exampleScreen(); inline.blocks.find((block: any) => block.type === 'miniapp')!.markup += '<script>void 0</script>';
    expect(() => validateScreenResponse(inline, { mode: 'miniapp' })).toThrow();
  });
});
