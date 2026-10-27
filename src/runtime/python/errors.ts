export function explainPythonError(error: string) {
  if (error.includes('SyntaxError')) return 'Python не смог прочитать команду. Проверьте одинаковые кавычки и закрывающие скобки. Номер строки указан в сообщении ниже.';
  if (error.includes('IndentationError') || error.includes('TabError')) return 'Проверьте отступы в начале строк. В первом уроке команды print() пишутся без отступов.';
  if (error.includes('NameError')) return 'Это имя Python пока не знает. Проверьте написание команды; текст внутри print() должен быть в кавычках.';
  if (error.includes('ModuleNotFoundError') || error.includes('ImportError')) return 'Модуль не найден в этой среде. Установка дополнительных пакетов и доступ в сеть здесь отключены.';
  if (error.includes('EOFError') || error.includes('OSError: [Errno 29]') || error.includes('I/O error')) return 'Закончились строки для input(). Добавь значения в «Ввод программы» перед запуском: один вызов input() читает одну строку.';
  return 'Прочитайте сообщение ниже. Исправьте код и попробуйте ещё раз; каждый запуск использует чистый исполнитель.';
}
