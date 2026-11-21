# Mentor connections · 25 October 2026

Device settings now support explicit models through OpenAI, Google Gemini, Anthropic Claude, a user-selected compatible HTTPS API base, the existing OpenRouter/Cloudflare paths, downloaded embedded models and loopback Ollama/LM Studio/llama.cpp servers. External local connections use the OpenAI-compatible `/v1/models` and `/v1/chat/completions` routes; enter the server origin and an already loaded model ID. No model download or cloud fallback occurs when selecting an external server. A missing model leaves the previous connection intact.

Cloud connections requiring charge confirmation cannot activate before the user selects a model and accepts provider charges. Keys are cleared from inputs after success, retained only in server memory and excluded from profiles/catalogs/settings files. Non-secret provider/model/API-base choices can be restored on this device. Requests retain cancellation, strict JSON schemas, bounded responses and independent content/Python validation. Incompatible structured-output models fail explicitly; there is no unstructured or paid fallback.

Subscription preparation is deliberately unavailable: the catalog reports `configured:false, available:false`, the UI explains that service/payment selection is pending and the server rejects browser claims of payment/admin status. Future activation must authenticate the account and verify entitlement/quota on the server for each request; a browser flag cannot authorize access. No payment SDK, billing endpoint or subscription secret has been invented.

Protocol references: [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Google compatibility](https://ai.google.dev/gemini-api/docs/openai), [Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), [Ollama compatibility](https://docs.ollama.com/api/openai-compatibility). Adapter/UI tests use synthetic keys and controlled responses. A live local Qwen forecast returned all three periods; live paid cloud models and external local installations are not yet accepted.

# Актуальное состояние сервера и эксперимента

## Последний UX-hotfix · автоматический разбор

22 октября: исправлен отзыв согласия между вкладками, атомарно защищён от восстановления устаревшим сохранением. Перед запросом/показом ответа проверяется сохранённая редакция разрешения; авторазбор ждёт успешного commit. Отмена и таймаут имеют видимое объяснение, отказ сохранения блокирует отправку. Это privacy-field согласование, а не полный merge учебных профилей; контекст, ранее отправленный провайдеру, невозможно отозвать. Проверено на контролируемом API и синтетических профилях, не новой живой моделью.

Подготовленная Python-практика показывает компактный TutorPanel рядом с результатом, не скрытую форму внизу. Отдельный сохраняемый opt-in разрешает автоматический запрос по новому фактическому провалу; старое общее согласие не равно разрешению передачи кода. Один event ID — один POST, без auto-retry при ошибках/reload. Правка, отмена и отзыв согласия прекращают ожидание; ответ фиксируется как помощь, а не зачёт. Технические детали свёрнуты, свой вопрос доступен. Контракты серверного провайдера, независимая проверка и free-only routing сохранены. Тестирование изолировано от настоящего ключа; живой AI-ответ в этом hotfix не проверен. AUTO_ERROR_HELP.md описывает область действия и ограничения, включая неподключённые dynamic/native сценарии и межвкладочное разрешение.

## Новое подключение · OpenRouter

21 октября 2026: по выбору пользователя добавлен отдельный OpenRouter-адаптер с точным `google/gemma-4-31b-it:free`. Ключ только на сервере в игнорируемом `.env`; инструкции — [OPENROUTER.md](OPENROUTER.md). Запросы идут через прежние согласие, минимизацию, validators и независимую проверку кода. Фиксированный HTTPS endpoint, нулевые потолки цены, без платной подмены/плагинов/повторов; JSON object с последующей строгой проверкой приложения. Статус «Настроено» не выдаётся за реальную проверку модели. OpenAI/LM Studio/Windows Qwen сохранены. Контракт проверяется контролируемым fetch/HTTP и browser-тестами, не живой моделью. Публичный сервер/Android-cloud deployment и реальные ответы без ключа не проверены.

21 октября 2026: текущий обзор — PROJECT_STATE.md и COLLABORATION.md. Реальный Windows Qwen/Vulkan проверялся в прежних LIVE_AI/GENERATION_HOTFIX отчётах; старые фразы ниже «модель не подключена» относятся к своим этапам. OpenAI/LM Studio адаптеры сохранены, платные запросы и новый публичный multi-user backend в задаче GitHub не создавались. Android JNI assistant — незавершённый, выключенный по умолчанию эксперимент, не проверенный наставник. Независимая проверка Python не зависит от LLM. Dev API нельзя просто открывать в интернет без отдельной защиты.

---

# Сервер ИИ-наставника · v0.3.1–0.3.3

## Текущий срез v0.3.3
Добавлен серверный адаптер LM Studio, общий контракт промпта/схемы с OpenAI, проверка явного loopback-адреса без redirect, видимости конкретной модели, ограничений ответа и различение локального/облачного источника в UI. Настройка и точные ограничения: [LOCAL_AI.md](LOCAL_AI.md).

Пользователь подтвердил отсутствие LM Studio и модели. Живой ответ локальной/облачной модели не проверен: ниже исторические проверки API-контракта, а новые HTTP-тесты используют контролируемый сервер, не LLM. Персональная AI-программа пока остаётся незавершённой частью v0.3.3; этот адаптер её не заменяет. Все прежние правила согласия и независимости grader сохраняются.

Следующие разделы описывают исходный облачный сценарий и общие границы; для локального подключения используй LOCAL_AI.md.

## Запуск без расходов
Обычный клиент: npm ci; npm run dev. Во втором терминале: npm run server. Без настроенного провайдера (по умолчанию) API статуса возвращает available=false и интерфейс показывает «ИИ-наставник пока не подключён». Локальные подсказки явно подписаны как правила, не нейросеть.

Живые запросы в этом этапе НЕ выполнялись. API-ключ пользователь не предоставлял, средства не расходовались. Серверный контракт проверен внедряемым воспроизводимым тестовым провайдером только в server/tutor.test.mjs; в рабочем index.mjs нет переключателя на поддельную модель.

## Осознанное подключение пользователем
1. Прими решение использовать внешний платный API, создай ключ/лимиты самостоятельно. Мы не регистрируем аккаунт и не покупаем услуги.
2. Скопируй .env.example в .env в корне (вручную). Укажи OPENAI_API_KEY, OPENAI_MODEL (выбери поддерживающую Structured Outputs модель своего аккаунта) и TUTOR_ENABLED=true. Не добавляй префикс VITE_ и не вставляй ключ в UI/репозиторий/сообщения.
3. Перезапусти npm run server. Он читает .env только в Node. Node >=22.12, без дополнительных npm-зависимостей сервера.
4. В форме наставника разреши ИИ-обработку, прочитай список отправляемого и выбери контекст. Нажми «Отправить наставнику». При ошибке модель/аккаунт/баланс проверяются у провайдера, секретные детали сервер не показывает.
5. Отключить: снять разрешение в запросе/настройках, и/или TUTOR_ENABLED=false с перезапуском сервера.

В production vite build не создаёт сервер. Нужен отдельный Node-процесс и same-origin reverse proxy /api/tutor к 127.0.0.1:8787. Для preview на другом origin надо явно настроить APP_ORIGIN и reverse proxy. Не открывать этот development-сервер напрямую в интернет: публичное размещение потребует HTTPS, аутентификации, защищённого per-user rate limit, мониторинга и эксплуатационного аудита.

## Контракт и границы
GET /api/tutor/status → available/session (несекретный одноразовый для процесса CSRF capability). POST /api/tutor требует Origin=APP_ORIGIN, JSON, X-CodePath-Session, consent=true. Интерфейс обращается только к своему API. server/provider.mjs реализует заменяемый respond(context, signal); ключ есть только в объекте серверного адаптера.

POST принимает намерение help/recommend/map-goal/report/exercise-variant, язык, вопрос до 1000 символов; необязательно сводку только данного языка, цель до 600 символов и текущий exercise: код до 6000, stdout/error до 2000, условие до 2000 и текущий уровень/факт раскрытия помощи. Не передаёт полный Profile, черновики других упражнений, настройки, браузерную историю, личные данные. Неизвестные поля отбрасываются. Пользовательский вопрос всегда уходит провайдеру: не вводить личные сведения и секреты. Обрезка длинного контекста явно указана в UI.

По умолчанию код/цель/сводка НЕ выбраны. Согласие отзывное, его снятие отменяет клиентский запрос и очищает текущий ответ. Сервер не сохраняет историю и не пишет тексты/ключи в логи. Контекст каждого запроса самостоятельный; никаких общих бесед. store=false отключает хранение Response application state у OpenAI, но НЕ обещает zero retention: у провайдера могут быть отдельные журналы предотвращения злоупотреблений и условия аккаунта. Не приравнивать отсутствие серверной БД к отсутствию обработки внешним поставщиком.

Сводку фактов вычисляет приложение, сервер проверяет форму/границы/принадлежность языка; это локальные данные без независимой серверной аттестации. Согласованный frontend не отправляет данные без разрешения; сам consent boolean не доказывает личность произвольного HTTP-клиента.

## Ограничения и защита
- Сервер слушает только loopback. Origin/session+JSON проверяются до провайдера; CORS для чужих сайтов не включён.
- Общий body <=24000 байт, request/header timeout10s; один параллельный модельный запрос, provider timeout20s, client25s. Прерывание клиента передаётся provider AbortSignal.
- Не более12 запросов за час и30 за24ч на этот локальный процесс, включая ошибки; max_output_tokens=1000. Автоматических повторов НЕТ.
- Счётчики в памяти сбрасываются при перезапуске, это не финансовый hard cap. Для реального контроля расходов нужны ограничения аккаунта/проекта провайдера. Отмена уже начавшегося запроса не гарантирует отсутствие начисления.
- Системный prompt требует рассматривать код/вопрос/цель как недоверенные данные. Они передаются отдельным JSON в user input, не подставляются в серверные инструкции.
- Structured Outputs: текст и recommendations со skillId, lessonId, reason, evidenceIds. Сервер допускает только registered verified eligible навыки этого языка и известные ссылки на переданные факты. Неизвестные, чужие, preparing или недоступные без prerequisite рекомендации отклоняются целиком. Клиент повторно сверяет доступность.
- У модели нет инструментов исполнения, endpoint записи прогресса или права сменить маршрут. React выводит ответ текстом, не HTML/Markdown-инструкциями и не автоматически исполняемым кодом.
- Формальные ограничения НЕ гарантируют истинность свободного текста или абсолютную защиту от prompt injection. Модель всё ещё может ошибаться/дать лишнюю помощь: UI маркирует ответ ИИ, а достижения считает только реальный grader. Запросы помощи учитываются отдельно, явное решение — с отметкой просмотра.
- Ошибки/таймауты/невалидные рекомендации не ломают Python/локальные проверки и не создают fake fallback AI.

## Официальная документация
Адаптер проверен по [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) и [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses): text.format JSON schema, strict=true, store=false, max_output_tokens и разбор output message/output_text. [Правила обработки данных OpenAI](https://developers.openai.com/api/docs/guides/your-data) отдельно описывают application state и abuse-monitoring retention; store=false не обещает отсутствия всех журналов. Модель выбирает пользователь, доступность и цены аккаунта не проверялись. Живой end-to-end внешний API остаётся непроверенным без отдельного решения/ключа.

## Проверки
server/tutor.test.mjs запускает настоящий HTTP на случайном loopback-порту с внедрённым контролируемым провайдером: отключение, согласие/Origin/session, лимиты/body, неизвестные навыки/язык/факты, изоляция запросов, таймаут/error без retry, квота. Адаптер OpenAI проверяется transport double, не платным запросом. Browser route doubles проверяют только UI-контракт и НЕ выдаются за проверку настоящей модели.

## Дополнение v0.3.2
Варианты генерируются только как параметры закрытого проверенного шаблона: AI_EXERCISES.md. Сервер и клиент независимо валидируют skill/template/version/parameters; критерии, код и успех не приходят от модели. Схема Responses остаётся text.format/json_schema/strict, а семантическая проверка обязательна. При429 провайдера — сообщение о квоте, без автоматических повторов/расходов/подмены.
Объяснение ошибки использует прежний help: отдельное согласие на код теперь включает фактические результаты проверок. До открытия панели нет даже status-запроса, сама кнопка «Объясни ошибку» ничего не отправляет.
OpenAI — существующий технический адаптер, не обещание бесплатного сервиса. Новых провайдеров/ключей не добавлено. Живая модель по-прежнему не проверена и не подключена автоматически. Проверка контракта тестовым провайдером НЕ считается живымAI.

## program-plan · v0.3.3 в разработке
Общий providerSpecification поддерживает отдельную строгую схему предложения программы. Сервер проверяет real skills/prerequisites/availability/evidence, клиент повторяет. Никакого права модели завершать упражнения. Подробности, согласие, сохранение версий и границы незавершённого Architect/Creator: [AI_PROGRAMS.md](AI_PROGRAMS.md). Локальная интеграция подготовлена по просьбе пользователя, живая модель отсутствует.

## Контекст практики программы · v0.3.3
Exercise-variant может получить programStep только с action/difficulty: сервер ограничивает allowedTemplates и повторно проверяет ответ, клиент до preflight и сохранение против принятой версии проверяют то же. Эти два поля явно раскрыты перед отправкой; весь план/код автоматически не отправляются. При разрешении сводки progress запрос может содержать preparedLessonIds текущего языка, отдельно от completedLessonIds/facts. Ссылки валидируются; подготовленность не объявляется mastery/завершением авторского урока и не разрешает transfer без прежних подтверждений. Факты — данные локального клиента, не независимая аттестация сервера. Контракт проверен controlled HTTP/UI, не живой LLM: пользователь подтвердил отсутствие модели.


## Актуализация: встроенная модель, 20 октября 2026

Новые оригинальные curricula/materials и собственный Windows llama.cpp-процесс: DYNAMIC_LEARNING.md / EMBEDDED_AI.md. Настоящие CPU-ответы получены; подробная граница проверки, старые неудачи и реальный Python replay — LIVE_AI.md. Предыдущие утверждения «модель отсутствует» выше описывают исторические этапы.

Рекомендация/объяснение модели не являются проверкой кода. Числовое assessment строит приложение из валидированной формулы, а не берёт модельный вариант ответа. Узкий numeric-claims guard отклоняет доказуемо противоречивые литеральные сравнения; непроверенная проза по-прежнему может ошибаться. Полноценный контекстный чат произвольного динамического урока не подменяется фиктивным зарегистрированным lessonId и остаётся отдельной работой.

## Текущий стабилизационный срез

Динамические curricula/materials используют управляемые сервером задачи с прежними consent/provider/quota/validation, не новый AI-stack. См. GENERATION_HOTFIX.md. Настоящий Qwen3 через owned Vulkan проверен отдельно от mocks. Локальные ответы не являются гарантией педагогического качества/общего фактчекинга; один ранний live UI timeout не получил доказанной причины и не скрыт. OpenAI/LMStudio сохранены; платных запросов не делалось.
# Текущий срез наставника · 23 октября 2026

Прямой вопрос локальному наставнику Windows проверен через живой UI. Таймауты и ожидание загрузки модели связаны с формами; полный урок `activities-v1` модель пока не выдаёт валидным. Внешние API не проверялись реальными ключами. Текущие критерии проверки описаны в [Проверке качества уроков](GENERATION_QUALITY.md).
