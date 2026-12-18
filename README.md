# CodePath

Учитесь программировать, решайте задания и проверяйте свой код в песочнице.

## Android · закрытая бета

[Скачать актуальный APK](https://github.com/jdhrrjdfi-art/CodePath-Android-Updates/releases/latest) · [Как пользоваться](docs/USER_GUIDE.md)

<p>
  <img src="public/guide/android-home.png" width="245" alt="Главная CodePath на Android с курсами Python и основы информатики">
  <img src="public/guide/android-playground.png" width="245" alt="Песочница CodePath на Android с выбором языков программирования">
</p>

## Сайт · закрытая бета 0.8.5

[Открыть CodePath](https://cpdth.pages.dev/) · [Изменения и известные ограничения](https://github.com/jdhrrjdfi-art/CodePath/releases/tag/v0.8.5) · [Локальный запуск](CONTRIBUTING.md#локальный-запуск)

## Навигация по проекту

- [Карта проекта](docs/PROJECT_MAP.md) — назначение каталогов, расположение компонентов и логики, команды и ограничения Production.
- [Правила разработки](AGENTS.md) — границы изменений, работа с данными и проверками.
- Клиент: `src/pages/` (страницы), `src/components/` (общие компоненты), `src/styles/` и `src/appearance/` (стили и оформление).
- Области приложения: `src/accounts/`, `src/ai/`, `src/content/`, `src/learning/`, `src/editor/`, `src/runtime/`, `src/storage/`.
- Сервер и Cloudflare: `server/`, `workers/`, `scripts/cloudflare/`; браузерные сценарии: `tests/`.
- Android: `android/` и `scripts/android/`; опубликованные/локальные сборки сохраняются вне Git checkout.
