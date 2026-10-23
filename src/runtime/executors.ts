import { t } from "../i18n/locale";
import type { CodeExecutor } from '../domain/learning';

export const executors: readonly CodeExecutor[] = [
  { id: 'browser-web', get title() { return t("Браузерный HTML/CSS/JavaScript"); }, status: 'available', languageIds: ['html', 'css', 'javascript'], outputKind: 'document' },
  { id: 'pyodide', title: 'Python / Pyodide', status: 'available', languageIds: ['python'], outputKind: 'console' },
];

export const getLanguageExecutor = (languageId: string) => executors.find((executor) => executor.status === 'available' && executor.languageIds.includes(languageId));
