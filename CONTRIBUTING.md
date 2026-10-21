# Совместная разработка codepath

Приватный репозиторий `CodePath-AI` принадлежит владельцу проекта. Доступ другу — **Write**, не Admin. Название репозитория историческое; видимый бренд приложения остаётся `codepath`.

## Первый запуск
1. Владелец приглашает точный GitHub-ник: **Settings → Collaborators → Add people**, роль Write. Приглашённый принимает приглашение своим аккаунтом. Без принятого доступа clone вернёт ошибку.
2. Авторизуйтесь через `gh auth login` или Git Credential Manager. Не пересылайте пароли/токены и не помещайте их в URL.
3. Клонируйте проект и установите Node.js 24 LTS (минимум 22.12):

```sh
git clone https://github.com/jdhrrjdfi-art/CodePath-AI.git
cd CodePath-AI
npm ci
npm run dev
```

Приложение: http://127.0.0.1:5173. Подготовленные уроки, Monaco и Python работают без платного API. `.env.example` — только образец; необязательный `.env` остаётся локальным. Сервер `npm run server` без провайдера честно сообщает о недоступном ИИ. Для Windows Qwen прочитайте docs/EMBEDDED_AI.md и docs/GENERATION_HOTFIX.md: веса и runtime скачиваются отдельно только с разрешения. Android SDK/Gradle/ключи также не входят в Git, инструкция docs/ANDROID.md. Экспериментальный Android assistant не готов.

## Ветка → Pull Request → проверка
1. Прочитайте AGENTS.md, docs/PRODUCT_VISION.md, docs/ROADMAP.md, актуальный верх docs/PROJECT_STATE.md и документы компонента.
2. Создайте Issue по шаблону Bug Report / Feature Request / Improvement. Согласуйте крупные изменения архитектуры **до** реализации. Метки: bug, enhancement, android, ai, languages, ui, documentation.
3. Обновите чистую локальную main и создайте собственную ветку:

```sh
git switch main
git pull --ff-only
git switch -c feature/android-ai
```

Другие имена: `feature/language-runtime`, `fix/navigation`, `ui/animations`. Не переключайте/не очищайте ветку с несохранённой работой другого участника.
4. Делайте небольшие законченные изменения. Сохраняйте разделение UI/контента/runtime/проверок/хранения, старые ID уроков, appId и профиль. Начальный код не должен проходить проверку, эталон должен. Не тестируйте сброс на реальных данных. Новая зависимость требует обоснования.
5. Запустите проверки:

```sh
npm run typecheck
npm test
npm run build
npm run test:snapshots
```

`npm test` включает unit и интеграционные HTTP/storage тесты. Для интерфейса и исполнителей дополнительно `npx playwright install chromium` и `npm run test:e2e` (новый синтетический профиль). Проверяйте 390px, обе темы и клавиатуру. Реальная модель/Android/слышимость проверяются отдельно; mocks не доказывают их работу. Не прикладывайте сырые логи с секретами.
6. Добавьте **конкретные** исходники, проверьте индекс и создайте commit:

```sh
git add src/ docs/
node scripts/git-audit.mjs --staged
git diff --cached --stat
git commit -m "Describe a focused change"
git push -u origin feature/android-ai
```

Перед commit проверяйте, что не потеряли нужные конфиги/тесты. Аудит блокирует известные секреты, запрещённые пути, бинарные артефакты и большие файлы; это эвристика, ручной просмотр обязателен.
7. Откройте Pull Request в `main` через GitHub или `gh pr create --base main`, заполните шаблон и запросите review второго участника. CI должен быть зелёным. При замечаниях добавьте исправления в ту же ветку и повторите проверки.
8. Только после согласования и успешных проверок владелец объединяет PR. **Auto-merge, force push, прямые рабочие push в main и объединение непроверенных изменений запрещены процессом.** Первый импорт — отдельное разрешённое исключение.
9. После merge: `git switch main` и `git pull --ff-only`. Удаляйте только свою уже объединённую ветку.

## Защита main и ограничения тарифа
Целевые правила: один независимый approving review, сброс approvals при новых commit, обязательный `Source, types, tests, build`, актуальная ветка, разрешённые обсуждения, запрет force push/удаления, применение к администраторам. Auto-merge репозитория должен быть выключен.

Серверная защита private-репозиториев зависит от тарифа GitHub. При отказе на Free **не делайте репозиторий публичным и не покупайте тариф**: остаётся обязательный ручной PR/review/CI-процесс. Это договорённость, не технический запрет прямого push для Write. Фактический результат настройки фиксируется в docs/COLLABORATION.md. [Официальные условия](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Безопасность и снапшоты
Никогда не добавляйте `.env`, токены, пользовательские профили/IndexedDB, state браузера, логи, веса, SDK/runtime, APK/EXE, зависимости, архивы/снапшоты и ключ подписи. Разрешены `.env.example`, конфиги, тесты, исходники JNI и небольшие лицензированные ресурсы. Не заменяйте лицензии сторонних ресурсов лицензией проекта.

Локальные COMPLETE-снапшоты сохраняются рядом с проектом по AGENTS.md; Git их не заменяет. Перед крупной архитектурой — before-architecture, после этапа — after-stage. Не отправляйте архив в Issue/PR. Обнаружили секрет — остановите push, сообщите владельцу без значения секрета; удаление из нового commit не удаляет его из старой истории.
