export const practiceKinds = ['C', 'M', 'E', 'F', 'W'] as const;
export type PracticeKind = typeof practiceKinds[number];

type ChoicePractice = { kind: 'C' | 'M' | 'E'; prompt: string; code?: string; options: { text: string; correct: boolean }[] };
type WrittenPractice = { kind: 'F' | 'W'; prompt: string; code?: string; expected: string };
export type NativePractice = ChoicePractice | WrittenPractice;

export function nativeTheory(text: string, topic: string, exampleLabel: string) {
  let fenced = false;
  return text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').split(/\r?\n/u).flatMap(line => {
    if (/^\s*\x60{3}/u.test(line)) { fenced = !fenced; return [line]; }
    if (fenced) return [line];
    const heading = line.trim().replace(/^#{1,6}\s*/u, '').replace(/\*\*|__/gu, '').trim();
    if (/^(?:practice(?: tasks)?|exercises?|tasks|практика|упражнения|задания)\s*:?\s*$/iu.test(heading)) return [];
    if (heading.toLowerCase() === topic.toLowerCase()) return [];
    const label = /^(lesson(?: +[0-9]+)?|theory|worked exam(?:pl|bl)e|example|урок(?: +[0-9]+)?|занятие|теория|разобранный пример|пример)(?:\s*[:.\-–—]\s*(.*))?$/iu.exec(heading);
    if (!label) return [line];
    if (/^(?:lesson|урок|занятие)/iu.test(label[1])) return [];
    const example = /exam(?:pl|bl)e|пример/iu.test(label[1]);
    return example ? [exampleLabel + (label[2] ? ': ' + label[2] : '')] : label[2] ? [label[2]] : [];
  }).join('\n').trim();
}

export const practiceInstruction = 'Rows: C|prompt|right|wrong|wrong; M|prompt|right1|right2|right3|wrong1|wrong2; E|prompt|code|right|wrong|wrong; F|prompt|starter|expected; W|prompt|expected. One row per kind. Encode code line breaks as \\n.';

export function readPractice(raw: string, kinds: readonly PracticeKind[]): NativePractice[] {
  const found = new Map<PracticeKind, NativePractice>();
  const prompts = new Set<string>();
  for (const rawLine of raw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').split(/\r?\n/u)) {
    const [kind, prompt, ...args] = rawLine.trim().replace(/^(?:[-*]|\d+[.)])\s+/u, '').split('|').map(part => part.trim()) as [PracticeKind, string?, ...string[]];
    if (!kinds.includes(kind) || found.has(kind) || !prompt || prompt.length > 240 || prompts.has(prompt.toLowerCase())
        || args.some(part => !part || part.length > 500)) continue;
    if (kind === 'F' && args.length === 2 || kind === 'W' && args.length === 1) {
      found.set(kind, { kind, prompt, ...(kind === 'F' ? {code: args[0].replace(/\\n/g, '\n')} : {}), expected: args.at(-1)!.replace(/\\n/g, '\n') });
    } else if ((kind === 'C' && args.length === 3) || (kind === 'E' && args.length === 4) || (kind === 'M' && args.length === 5)) {
      const code = kind === 'E' ? args.shift()!.replace(/\\n/g, '\n') : undefined;
      if (new Set(args.map(option => option.toLowerCase())).size !== args.length) continue;
      const options = args.map((text, index) => ({ text, correct: index < (kind === 'M' ? 3 : 1) }));
      // Keep answer positions stable for a lesson, while varying positions across questions.
      const offset = Array.from(prompt).reduce((sum, char) => sum + char.codePointAt(0)!, 0) % options.length;
      found.set(kind, { kind, prompt, code, options: [...options.slice(offset), ...options.slice(0, offset)] });
    }
    if (found.has(kind)) prompts.add(prompt.toLowerCase());
  }
  return kinds.flatMap(kind => found.get(kind) ?? []);
}

export function practiceMatchesTheory(task: NativePractice, theory: string, topic: string) {
  const stem = (text: string) => (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map(word => word.slice(0, 5));
  const vocabulary = new Set(stem(topic + ' ' + theory));
  return stem(task.prompt + ' ' + (task.code ?? '')).some(word => vocabulary.has(word))
    || /\d/u.test(theory) && /\d/u.test(task.prompt);
}

export function lessonInline(text: string) {
  return text.replace(/^\s*#{1,6}\s+/gmu, '').split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|__[^_\n]+__)/u).filter(Boolean);
}
