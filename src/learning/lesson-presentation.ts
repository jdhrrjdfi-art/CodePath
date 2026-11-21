export interface LessonBlock { kind: 'text' | 'code' | 'output'; text: string }

// Presentation only. Stored prompts, option values, answer indices and executable
// source stay untouched. Unknown formats remain complete readable text.
export function lessonBlocks(value: string, pairedOutput = false): LessonBlock[] {
  const output = /(?:^|\r?\n)(?:Ожидаемый вывод|Expected output):[ \t]*\r?\n/i.exec(value);
  if (output) {
    const before = value.slice(0, output.index).trim();
    const tail = value.slice(output.index + output[0].length);
    const boundary = pairedOutput ? /(\r?\n)(\r?\n)(?=\S)/.exec(tail) : null;
    return [...(before ? [{ kind: 'text' as const, text: before }] : []),
      { kind: 'output', text: boundary ? tail.slice(0, boundary.index) + boundary[1] : tail },
      ...(boundary ? [{ kind: 'code' as const, text: tail.slice(boundary.index + boundary[0].length) }] : [])];
  }
  const fence = /```[^\r\n]*\r?\n([\s\S]*?)\r?\n```/.exec(value);
  if (fence) return [
    ...(value.slice(0, fence.index).trim() ? [{ kind: 'text' as const, text: value.slice(0, fence.index).trim() }] : []),
    { kind: 'code', text: fence[1] },
    ...(value.slice(fence.index + fence[0].length).trim() ? [{ kind: 'text' as const, text: value.slice(fence.index + fence[0].length).trim() }] : [])];
  const code = /\b(?:print|console\.log|printf)\s*\(["']/.exec(value);
  const ending = /[);]\s*(\?)?\s*$/.exec(value);
  if (code && ending) {
    const prefix = value.slice(0, code.index).trim();
    return [
      ...(prefix ? [{ kind: 'text' as const, text: prefix + (ending[1] && !prefix.endsWith('?') ? '?' : '') }] : []),
      { kind: 'code', text: ending[1] ? value.slice(code.index, ending.index + 1) : value.slice(code.index) }];
  }
  return [{ kind: 'text', text: value }];
}
