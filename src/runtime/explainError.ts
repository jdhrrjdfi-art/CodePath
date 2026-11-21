import { t } from "../i18n/locale";
export function explainRuntimeError(message: string): string | undefined {
  if (/is not defined/.test(message)) return t("Переменная не найдена. Проверьте её имя и объявите её до использования.");
  if (/Cannot read properties of null|is null/.test(message)) return t("Элемент не найден. Сравните селектор в JavaScript с id или class в HTML.");
  if (/Unexpected token|Unexpected end|missing \)|Invalid or unexpected token/.test(message)) return t("Похоже на ошибку синтаксиса. Проверьте кавычки, скобки и запятые рядом с местом последнего изменения.");
  if (/is not a function/.test(message)) return t("Это значение нельзя вызвать как функцию. Проверьте имя метода и тип переменной.");
  if (/Maximum call stack/.test(message)) return t("Слишком много вложенных вызовов. Если функция вызывает себя, добавьте условие остановки.");
  return undefined;
}
