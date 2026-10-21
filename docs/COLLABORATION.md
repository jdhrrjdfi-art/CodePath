# Приватная совместная разработка

## Объём первого импорта
Размещается текущая рабочая копия, не восстановленный старый snapshot: React/TypeScript/Vite, Python/веб-runtime, серверные контракты/провайдеры, обучение, прогресс и настройка IndexedDB, Android Java/JNI/build-исходники, тесты, документация, лицензии и небольшие локальные ресурсы. Видимое название остаётся codepath, репозиторий называется CodePath-AI.

Незавершённый Android assistant сохранён как эксперимент, выключенный по умолчанию. Нет подтверждённого качества русского AI/готовой APK alpha.3/проверки телефона. Существующие API-серверы предназначены для локальной разработки, их нельзя без аутентификации/TLS/изоляции пользователей публиковать в интернете. Настоящие ключи, профили и runtime в импорт не входят.

## Подключено и проверено 21 октября 2026
Репозиторий: **https://github.com/jdhrrjdfi-art/CodePath-AI**, ID 1428585724, владелец `jdhrrjdfi-art`, **PRIVATE**, default branch **main**. Первый commit `02a0c0dbb142c90e5194419d167196e77c6dfa1d` загружен и серверная ссылка main сверена с локальной. 377 файлов исходников/документов/тестов, без моделей и пользовательских данных. Предыдущих remote/commit не было; история не подменялась. Авторство — GitHub noreply, не личная почта.

Повторный browser device login не потребовался: использована существующая авторизация того же аккаунта в Git Credential Manager. Credential передавался только в память процесса CLI; значения не выводились, не записывались в исходники/документы/снапшоты. Не присылайте пароли и токены в чат.

Для `celxca2282-blip` **отправлено приглашение Write**, invitation ID 338955914; GitHub API подтвердил `permissions: write`. На момент проверки приглашение ожидает принятия, это не подтверждённый вход друга. Друг открывает https://github.com/jdhrrjdfi-art/CodePath-AI/invitations своим аккаунтом и принимает приглашение. Admin/Owner не выдавались. Процесс и команды — [CONTRIBUTING.md](../CONTRIBUTING.md).

## Настройки репозитория после подключения
Имя CodePath-AI, PRIVATE, default main, Issues включены, auto-merge выключен. При совпадении имени нужно согласовать другое; существующий репозиторий/remote не подменять. Force push запрещён. Целевые branch protection: один независимый review с dismiss stale approvals, обязательный CI `Source, types, tests, build`, strict up-to-date, resolved discussions, no force/deletion, enforce admins.

**Фактический результат:** private/default main/Issues/auto-merge=false подтверждены API. Все семь требуемых labels существуют. Созданы приоритетные задачи [Android AI #1](https://github.com/jdhrrjdfi-art/CodePath-AI/issues/1) и [следующий независимый runtime #2](https://github.com/jdhrrjdfi-art/CodePath-AI/issues/2).

Попытка включить защиту main получила **HTTP 403: требуется GitHub Pro или public repository**. Ничего не куплено, репозиторий остался PRIVATE. Защита **не включена**: PR/review/CI — обязательная договорённость, но Write технически допускает прямой push. Auto-merge выключен на сервере; автоматического workflow для merge нет. [Условия GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Проверки и ограничения
CI использует Node 24, npm ci, audit index, typecheck, unit/integration, build и snapshot infrastructure tests. Права workflow contents:read, actions закреплены SHA, нет pull_request_target, секретов, загрузки моделей, APK и автоматического merge/deploy. Полные Playwright/живые LLM/Android — отдельные локальные проверки. Наличие CI-файла не означает выполненный серверный CI: результат проверяется после push. Не добавлять платные runner/сервисы; ограничения бесплатной квоты учитывать отдельно.

Аудит Git читает все staged bytes, а не только рабочие файлы. Скан эвристический, не гарантирует обнаружения любой обфускации/личных данных. Перед публикацией нужен ручной обзор списка файлов и новых документов. Логи/профили/экспорт/пакеты/архивы/веса/SDK/ключи исключены; scripts/snapshots обязательно включён. Исследовательские отчёты вне дерева не загружаются. Исторические документы содержат прежние локальные пути и публичные ссылки на инструменты/модели; это не профили учащихся и не credential.

## Фактические результаты
- Fresh local: typecheck, **240 unit/integration**, production build, **103 Playwright**, **14 snapshot tests** прошли в COMPLETE `private-collaboration-prepared_9f207468`. В новом итоговом snapshot проверки выполняются заново; источник истины — его CHECKS.json.
- Чистый local clone первого commit: `npm ci` (0 найденных vulnerabilities на тот момент), typecheck, 240 unit/integration, build и 14 snapshot tests — PASS. Это воспроизводимость исходников, не физический Android-тест.
- Настоящий GitHub Actions [CI run 39627705220](https://github.com/jdhrrjdfi-art/CodePath-AI/actions/runs/39627705220) на Ubuntu завершился **success**, commit `02a0c0d`. Последующие commit должны пройти собственный CI; зелёный первый run не доказывает будущие изменения.
- Список Git и allow-list сверены: 377/377 файлов, без пропусков/лишних. Source и staged-bytes heuristic scan — PASS; личных email, профилей и secret findings не найдено. Новые регрессии дополнительно проверяют запрет бинарных артефактов и чтение staged secret вместо чистого рабочего файла.

Итоговый COMPLETE/ZIP проверяется отдельным восстановлением в пустую папку. Ни Git, ни исходный ZIP не сохраняют пользовательский браузерный профиль или private signing key. Android AI, физическая слышимость/устройство и новые LLM-запросы здесь не проверялись.
