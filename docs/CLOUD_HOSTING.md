# Облачный хостинг CodePath

Статус на 26 ноября 2026: production-проект Cloudflare Pages `cpdth` не менялся. Отдельный Direct Upload проект `codepath-patch10-preview` — только preview. В нём настроена D1 `codepath-preview-accounts` (ID `186acddf-81fa-401e-a775-a61edc7b2930`); миграция создала и API-запрос подтвердил таблицы аккаунтов, сессий, прогресса, настроек, проектов и rate limits. Pages Worker развёрнут в preview; экран Cloudflare подтверждает Workers AI binding с именем `AI`. Для preview задан Google Client ID из существующей конфигурации CodePath. Последний deployment `83c11c57-9ba9-4214-8df2-c0f0f7562153` получил `success` от Pages API. Ответы `/api/accounts/config` и `/api/tutor/status` из среды разработки получить не удалось из-за сетевого тайм-аута; вход и живой ответ модели не подтверждены. Google Console должна разрешать preview origin, это отдельно не проверено. Preview по-прежнему закрыт Cloudflare Access.

Это отдельная новая схема аккаунтов на Workers/D1; реальную пользовательскую базу не переносили. `GOOGLE_CLIENT_ID` уже задан только в preview, но вход нельзя считать проверенным, пока Google Console не разрешит origin preview-домена и не пройдёт живой вход. Email и GitHub-вход в этом Worker пока не реализованы. Для AI Pages Worker использует Cloudflare binding `AI`, который уже добавлен в preview через Dashboard. Доступ к preview ограничен Cloudflare Access; для живой проверки нужно открыть deployment в авторизованном браузере. Не включать production.

## Выбранная схема

- **Cloudflare Pages** — статический веб-клиент Vite (`npm run build`, выходной каталог `dist`). Это даёт адрес для проверки веб-версии. Сайт пока помечен как находящийся в разработке.
- **Workers AI** — модель запускается через binding `env.AI` внутри Pages Worker; AI API key не передаётся браузеру.
- **Pages Functions + D1** — серверные маршруты аккаунтов, tutor и синхронизации; локальная SQLite не затрагивается.

Бесплатность не гарантируется навсегда. Текущие лимиты зависят от тарифа, модели и учётной записи; при превышении бесплатных дневных квот часть запросов может завершиться ошибкой. До любых подключений проверить тариф и биллинг, отключить платные продукты/кредиты и выставить ограничения, если они доступны.

## Предварительный статический preview

После подключения актуального Git-репозитория к Cloudflare Pages использовать:

- корень проекта: `/`;
- команда сборки: `npm run build`;
- каталог результата: `dist`;
- версию Node.js не ниже 22.12;
- production secrets не добавлять: сборка клиента не должна содержать токены AI или аккаунтов.

До включения автоматического production-развёртывания проверить preview-сборку и пройти релизные критерии в `RELEASE_GATES.md`. Git-интеграция Pages автоматически создаёт deployment при push в подключённую ветку, поэтому сначала подключать отдельную preview-ветку, а не `main`.

## AI API

Использовать серверный маршрут `/api/tutor` и Workers AI binding `AI` только из Pages Function. `CLOUDFLARE_API_TOKEN` остаётся серверным секретом для подписания короткоживущей сессии и не помещается в `VITE_*`, клиентские файлы, APK, Git или логи. AI-маршрут требует согласия на отправку запроса, rate limit и возможности отключить вызовы при исчерпании квоты.

Для Workers AI отдельно перепроверять доступность выбранной модели на Workers Free: список моделей и ограничения меняются. Текущий локальный адаптер рассчитан на Node.js и Cloudflare HTTP API; это не доказательство совместимости с Workers Runtime.

## Аккаунты и синхронизация

Текущие `server/accounts*.mjs` используют Node.js `node:sqlite`, локальный файл SQLite, файловую систему, почтовый отправитель и OAuth-настройки. Cloudflare Worker не сможет запустить этот сервис напрямую. Публичный HTTPS и OAuth-redirect сейчас не настроены.

До переноса в Workers + D1 нужно:

1. Создать Issue с архитектурой и планом миграции; получить независимое ревью согласно `CONTRIBUTING.md`.
2. Перенести схему SQLite в D1 миграциями, сохранив пользователей, сессии, CSRF, rate limits, прогресс, проекты и проверки уникальности.
3. Заменить Node crypto/HTTP/SMTP/OAuth вызовы на совместимые с Workers APIs или отдельные защищённые сервисы.
4. Покрыть тестами вход Google, GitHub и email, OAuth callback, logout/revocation, восстановление сессии, CSRF, rate limits, владельца и конфликтующие синхронизации.
5. Подготовить план безопасного переноса базы, резервной копии и отката; не переносить реальную базу до отдельного разрешения.
6. Настроить точный HTTPS-origin и OAuth redirect URI, секреты и обязательную серверную проверку доступа к каждому аккаунтному маршруту.
7. Проверить изолированную preview-среду с синтетическими учётными записями и доказать, что профиль, история и ключи не попали в клиентскую сборку.

Не создавать второй auth stack. Не открывать напрямую текущий локальный сервер аккаунтов и не переключать production-origin до завершения проверки.

## Что нужно для реального развёртывания

- Подключённый актуальный репозиторий и права на создание Cloudflare Pages проекта.
- Отдельный account-scoped API token с правом `Cloudflare Pages: Write` для управления Pages. Существующий AI-токен оставить отдельным; секрет не отправлять в чат. Текущий токен проходит проверку подлинности, но Pages API отвечает `Authentication error`, поэтому этим ключом проект создать или загрузить нельзя.
- Сначала отдельное preview-развёртывание статического клиента.
- Для AI и аккаунтов — согласованный Issue, реализация Workers API, D1 и проверка тарифных настроек.
- Отдельное прямое разрешение владельца перед публикацией и перед изменением/переносом реальной базы аккаунтов.

Preview загружается из `dist` скриптом `node --env-file=.env.cloudflare.local scripts/cloudflare/deploy-preview.mjs`. Он сам собирает `workers/pages-entry.mjs` в `dist/worker-build/_worker.js` через Rolldown, затем публикует файлы и Worker. По умолчанию скрипт целится только в отдельный проект `codepath-patch10-preview` и ветку `codepath-patch10-preview`. Явный флаг `--production` переключает цель на Production-проект `cpdth` и ветку `main`; перед его использованием нужно выполнить релизные проверки и получить разрешение владельца на публикацию. Скрипт использует отдельную переменную `CLOUDFLARE_PAGES_API_TOKEN`, не заменяя `CLOUDFLARE_API_TOKEN`. Для создания D1 и первого Worker отдельный deploy-токен хранится под именем `CLOUDFLARE_DEPLOY_API_TOKEN`; минимально подтверждённые права создания — `D1: Edit` и `Workers: Admin`. Не подключать `main` на автодеплой, пока удалённая ветка отстаёт от рабочей версии.

### Куда вставить Pages token

Файл уже находится в корне `CodePath-worktree` и игнорируется Git. В конце `.env.cloudflare.local` добавь строку:

```dotenv
CLOUDFLARE_PAGES_API_TOKEN=сюда_вставь_новый_токен
```

Не вставляй токен в `.env.example`, исходники, GitHub или чат. Не удаляй существующие `CLOUDFLARE_API_TOKEN` и `CLOUDFLARE_ACCOUNT_ID`.

## Источники Cloudflare

- [Pages: Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [Pages: build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [Workers AI: pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [D1: limits](https://developers.cloudflare.com/d1/platform/limits/)
