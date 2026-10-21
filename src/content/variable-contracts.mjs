const scalar = value => typeof value === 'string' ? value.length <= 2000 : typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e9;
const line = value => value === undefined || value === null || Number.isInteger(value) && value > 0 && value < 100000;
export function validVariableTrace(value) {
  return Boolean(value && value.version === 1 && typeof value.supported === 'boolean' && Array.isArray(value.printed) && value.printed.length <= 10 &&
    (value.reason === undefined || typeof value.reason === 'string' && value.reason.length <= 100) && line(value.line) &&
    value.printed.every(item => scalar(item.value) && typeof item.reference === 'boolean' && line(item.line) &&
      Array.isArray(item.bindings) && item.bindings.length <= 30 && item.bindings.every(binding => typeof binding.name === 'string' && binding.name.length > 0 && binding.name.length <= 100 &&
        Array.isArray(binding.values) && binding.values.length > 0 && binding.values.length <= 30 && binding.values.every(scalar))));
}
export const variableSyntaxNote = 'Проверка этой задачи подтверждает присваивания и прямой вывод имени через print(), в том числе через другое имя. Вычисления можно сначала сохранить в переменной. Условия, циклы, свои функции и преобразования здесь пока не разбираются. Это граница проверки, не запрет на эксперименты в песочнице.';
