export interface SourceDiagnostic { line: number; column: number; message: string; file: string }
export function pythonSyntaxSource(files: string[]) {
  return `import json\nproblems = []\nfor filename in ${JSON.stringify(files)}:\n    try:\n        with open(filename, encoding="utf-8") as source:\n            compile(source.read(), filename, "exec")\n    except SyntaxError as error:\n        problems.append({"file": filename, "line": error.lineno or 1, "column": error.offset or 1, "message": str(error.msg)[:500]})\nprint(json.dumps(problems))`;
}
export function decodeDiagnostics(stdout: string, files: Record<string, string>): SourceDiagnostic[] {
  const result: unknown = JSON.parse(stdout);
  if (!Array.isArray(result) || result.length > 80) throw new Error('Неверный результат диагностики.');
  for (const row of result) if (!row || !Object.hasOwn(files, row.file) || !Number.isInteger(row.line) || row.line < 1 || row.line > files[row.file].split('\n').length || !Number.isInteger(row.column) || row.column < 1 || typeof row.message !== 'string' || row.message.length > 500) throw new Error('Неверная позиция ошибки Python.');
  return result;
}
