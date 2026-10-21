export const sourceFormats: Readonly<Record<string, { language: string; fileName: string; starter: string }>> = {
  python: { language: 'python', fileName: 'main.py', starter: '# Мой код\n' },
  typescript: { language: 'typescript', fileName: 'main.ts', starter: '// Мой код TypeScript. Выполнение пока недоступно.\n' },
  cpp: { language: 'cpp', fileName: 'main.cpp', starter: '// Мой код C++. Выполнение пока недоступно.\n' },
};
