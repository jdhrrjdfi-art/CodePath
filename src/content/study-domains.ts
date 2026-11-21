import { t } from "../i18n/locale";
export const studyDomains = [
  { id: 'computer-science', get title() { return t("Информатика и компьютерная инженерия"); } },
  { id: 'web-development', get title() { return t("Веб-разработка: Frontend, Backend, Fullstack"); } },
  { id: 'machine-learning', get title() { return t("ИИ, машинное и глубокое обучение"); } },
  { id: 'graphics', get title() { return t("3D, Three.js, WebGL и шейдеры"); } },
  { id: 'game-development', get title() { return t("Игры и игровые движки"); } },
  { id: 'applications', get title() { return t("Мобильные и десктопные приложения"); } },
  { id: 'systems', get title() { return t("Кибербезопасность, сети и операционные системы"); } },
  { id: 'embedded', get title() { return t("Робототехника, электроника и микроконтроллеры"); } },
  { id: 'engineering', get title() { return t("Алгоритмы, базы данных и DevOps"); } },
] as const;
