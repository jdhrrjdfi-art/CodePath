import * as monaco from 'monaco-editor/editor/editor.api';
import { codeCompletions, completionLanguages, completionPrefix } from './completions';
import { pythonSignature } from './python-intelligence';
import { t } from '../i18n/locale';

const providers = completionLanguages.filter(language => language === 'python' || language === 'cpp').map(language => monaco.languages.registerCompletionItemProvider(language, {
  triggerCharacters: ['.'],
  provideCompletionItems(model, position) {
    const line = model.getLineContent(position.lineNumber);
    const { prefix, start } = completionPrefix(line, position.column - 1, language);
    const end = model.getWordAtPosition(position)?.endColumn ?? position.column;
    const range = new monaco.Range(position.lineNumber, start + 1, position.lineNumber, end);
    const escapeSnippet = (text: string) => text.replace(/[\\$}]/g, '\\$&');
    return { suggestions: codeCompletions(language, prefix, model.getValue(), model.getOffsetAt(position)).map(entry => {
      const cursor = entry.cursor ?? entry.text.length;
      let text = entry.text;
      if (line[position.column - 1] === '(' && entry.cursor !== undefined && text.endsWith('()')) {
        text = entry.label;
      }
      return {
        label: entry.label,
        kind: entry.kind === 'variable' ? monaco.languages.CompletionItemKind.Variable
          : entry.kind === 'method' ? monaco.languages.CompletionItemKind.Method
          : entry.kind === 'class' ? monaco.languages.CompletionItemKind.Class
          : entry.kind === 'module' ? monaco.languages.CompletionItemKind.Module
          : entry.kind === 'property' ? monaco.languages.CompletionItemKind.Property
          : entry.kind === 'snippet' ? monaco.languages.CompletionItemKind.Snippet
          : entry.cursor !== undefined ? monaco.languages.CompletionItemKind.Function : monaco.languages.CompletionItemKind.Keyword,
        insertText: entry.snippet ?? escapeSnippet(text.slice(0, cursor)) + '$0' + escapeSnippet(text.slice(cursor)),
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range, detail: entry.parameters ? entry.label + '(' + entry.parameters.join(', ') + ')' : entry.description,
        documentation: entry.description, filterText: entry.filterText ?? entry.label,
      };
    }) };
  },
}));

providers.push(monaco.languages.registerSignatureHelpProvider('python', {
  signatureHelpTriggerCharacters: ['(', ','], signatureHelpRetriggerCharacters: [','],
  provideSignatureHelp(model, position) {
    const signature = pythonSignature(model.getValue(), model.getOffsetAt(position));
    return signature ? { value: { signatures: [{ label: signature.label, documentation: t(signature.description),
      parameters: signature.parameters.map(label => ({ label })) }], activeSignature: 0, activeParameter: signature.activeParameter }, dispose() {} } : undefined;
  },
}));

providers.push(monaco.languages.registerHoverProvider('python', {
  provideHover(model, position) {
    const word = model.getWordAtPosition(position);
    if (!word) return undefined;
    const offset = model.getOffsetAt({ lineNumber: position.lineNumber, column: word.endColumn });
    const entry = codeCompletions('python', word.word, model.getValue(), offset).find(entry => entry.label === word.word);
    if (!entry) return undefined;
    return { range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn),
      contents: [{ value: entry.description }, ...(entry.parameters ? [{ value: '```python\n' + entry.label + '(' + entry.parameters.join(', ') + ')\n```' }] : [])] };
  },
}));

if (import.meta.hot) import.meta.hot.dispose(() => providers.forEach(provider => provider.dispose()));
