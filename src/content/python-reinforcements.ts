import type { PythonExercise } from '../domain/python';

export const pythonReinforcements: Record<string, PythonExercise> = {
  'change-greeting': {
    id: 'greeting-goodbye', title: 'До встречи', prompt: 'Теперь напиши программу с нуля. Пусть она выведет «До встречи!» одной строкой.',
    objectives: ['Выведи точно «До встречи!» через print().'], starter: '', rule: { kind: 'fixed', expected: 'До встречи!' }, printCalls: 1,
    success: 'Получилось другое сообщение. Основное упражнение и его код остались на месте.', example: 'print("До встречи!")',
    similarExample: 'print("Хорошего дня!")', solutionExplanation: 'print показывает текст между кавычками. Скобки вызывают функцию, кавычки обозначают строку и не попадают в вывод.',
  },
  'your-name': {
    id: 'character-name', title: 'Имя персонажа', prompt: 'Придумай имя персонажа и выведи его одной строкой. Готовой команды в этом файле нет.',
    objectives: ['Выведи любое придуманное имя или ник через print().'], starter: '', rule: { kind: 'name' }, printCalls: 1,
    success: 'Имя выведено. Это отдельное закрепление, оно не заменяет основное упражнение.', example: 'print("Луми")',
    similarExample: 'print("Меня зовут Кай")', solutionExplanation: 'Для Python имя персонажа является обычной строкой. print выводит её без кавычек. Имя можно выбрать любое.',
  },
  'two-thoughts': {
    id: 'two-story-lines', title: 'История в двух строках', prompt: 'Придумай короткую историю: начало и продолжение. Выведи её двумя командами print(), каждую часть на своей строке.',
    objectives: ['Две непустые строки и два выполненных вызова print(). Текст истории на твой выбор.'], starter: '', rule: { kind: 'two-lines' }, printCalls: 2,
    success: 'Две части истории выведены по порядку. Код основного упражнения сохранён отдельно.', example: 'print("В саду появился кот")\nprint("Он принёс нам письмо")',
    similarExample: 'print("Начало дня")\nprint("Время прогулки")', solutionExplanation: 'Python выполняет первую команду, затем вторую. Каждый print по умолчанию заканчивает строку, поэтому части истории появляются одна под другой.',
  },
};
