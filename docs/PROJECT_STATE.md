# Актуальное состояние · приватный GitHub и совместная разработка

21 октября 2026. Текущая рабочая версия `0.3.2-alpha.3`, Android versionCode 30204. Это **незавершённая рабочая версия**, не проверенная новая Alpha APK. Git раньше отсутствовал; по прямому разрешению пользователя создана main и опубликован первый приватный импорт без восстановления старого архива поверх файлов. Git-история начинается с фактической текущей копии; старые локальные снапшоты не превращаются в выдуманные commit.

## Что существовало до этой задачи
- React/TypeScript/Vite, 3 Python-урока и 6 веб-уроков, Monaco/Pyodide и HTML/CSS/JavaScript sandbox, независимые черновики и сохранённая история IndexedDB `codepath-ai`.
- 20 языковых интересов с лицензированными SVG, собственный интерес, onboarding без навязанных языков, маршруты/цели/evidence, оформление, звуки и motion. Интерес не равен готовому курсу/исполнителю.
- Windows Qwen3/Vulkan и фоновые серверные задачи; живые проверки — прежние отчёты, не новый inference в задаче GitHub. Нет общедоступного безопасного облачного backend и авторизации.
- **Незавершённый Android compact AI эксперимент:** `src/ai/android-assistant.ts`, `AndroidAssistant.tsx`, TutorPanel, Java bridge/service/policy/model loader, JNI/CMake, build flag и compact model manifest/scripts. Сохранён в исходниках, не удалён. `codepathEmbeddedAi` по умолчанию false. Нет свежей native-компиляции/Android-приёмки этой ветви. Маленькая SmolLM2-кандидатура не показала приемлемого русского педагогического качества на Windows CPU; не выдавать её за готового наставника. Веса и исследовательские артефакты исключены из Git.
- Последний предшествующий COMPLETE — `before-android-embedded-100mb_5e7f53ac`, версия alpha.2, SHA ZIP `328e5462a3d49a42d64488b07f156ebbdca1657f63a7814b9a50e1f7ca3a4525`. Его TS/237 unit/103 e2e/13 snapshot — история, не доказательство текущей alpha.3.

## Что изменено именно для совместной разработки
Усилен `.gitignore`, исправлено старое правило `snapshots/`, которое ошибочно скрывало **scripts/snapshots/**. Добавлены LF/binary attributes, CI без моделей/ключей, три Issue forms, PR template, CONTRIBUTING, проверка байтов Git index на секреты/артефакты и её регрессии. Старый тест метаданных APK сверён с уже существовавшей alpha.3/30204; приложение ради теста не откатывалось. Обновлены текущие вводные документы; runtime, пользовательская база, редактор и обучение не переписаны.

На первом свежем прогоне typecheck прошёл, unit: 236 passed / 1 failed (устаревшее ожидание alpha.2). Исправление и новые проверки выполняются заново; окончательные результаты — CHECKS.json нового локального COMPLETE и фактический CI. Не подменять их зелёными старыми отчётами. Секретные значения нигде не публикуются. Репозиторий https://github.com/jdhrrjdfi-art/CodePath-AI создан и загружен: PRIVATE/default main подтверждены, первый GitHub CI успешен. celxca2282-blip приглашён с Write (ожидает принятия). Auto-merge выключен; branch protection недоступна на текущем тарифе (403), ручной PR/review обязателен. Fresh полный checkpoint: 240 unit/integration, 103 e2e, 14 snapshot, TS/build PASS. Детали и ограничения в COLLABORATION.md.

## Ближайшие приоритеты
Безопасные исполнители и проверки новых языков; пригодный локальный Android AI с настоящими quality/RAM/device тестами; сохранение независимой оценки кода; затем развитие программы/целей/оформления. Google-вход и облачная синхронизация — новый планируемый gate перед публичной Alpha, не существующая функция. Старые внутренние APK с Alpha-меткой сохраняются как исторические тестовые сборки.

Ниже — неизменённая история; читать её с учётом текущего верхнего раздела.

---

# codepath — Android/onboarding UI stabilization

21 октября 2026, технически 0.3.2-alpha.2, Android30203. Это ограниченный UI/UX-этап, не завершение всейv0.3.3/полноценного релиза. Видимые имя/CP-монограмма и `codepath.apk` без AI/Alpha/version badge. Последнее решение о брендинге заменяет только оформление, исторические записи ниже сохранены.

### Новое в этом этапе
20 метаданных языков (не новые исполнители/курсы), локальные лицензированные SVG и общий InterestIcon; единые доступные карточки/фильтры, язык/тема с UUID; незавершённый onboardingDraft отдельно от принятых интересов/знаний; reload/back/явный skip; короткие тексты и одна sticky CTA с safe area/visualViewport. Нейтральные нативные цвета заменили постоянный зелёный. При смене палитры отменяются старые цветовые эффекты.

Звук: прежние 3 пресета/громкость/категории/mute сохранены, новые разные selection/tab/error, сильнее sustain без изменения системной/сохранённой громкости. Измерено+8.95…9.54dB RMS preview при прежнем volume0.35, восьмиголосный peak0.548…0.591 приvolume1. Физическую слышимость должен подтвердить пользователь. Motion: реальные карточки/страницы/запуски/результаты,110/240/360ms, OFF/reduced motion; checkbox/card hit-test и Monaco не сдвигаются.

### Существовало и сохранено
3Python/6webуроков, реальный Monaco/Pyodide и независимые черновики, теория/проверки/помощь, маршруты/результаты/цели, эпоха/resetбарьерcodepath-ai,8 палитр/шрифты/меню. Windows Qwen/Vulkan/серверные задачи не переписаны. Android по-прежнему offline: нет встроенного LLM/генерации, облака/аккаунтов/импорта/файлового экспорта. Не выдавать работоспособность web/CPU за проверку Android.

### Фактическая проверка
До изменений полный зелёный архив 43f262b8:230unit/98e2e/13snapshot. Целевые новые сценарии:16 палитр/тем,320–1440px, Axe, реальные кадры и Web Audio, touch/custom/draft/reload/skip/settings/synthetic reset. Один старый Android-branding assert обнаружен и обновлён под новый видимый CP/отсутствие версии; production-сценарий повторяется. Окончательные TS/unit/integration/build/e2e/snapshot gates запускает штатный builder; свежий CHECKS.json в новом COMPLETE является авторитетным, не прошлые результаты. [Измерения](ONBOARDING_UI_VERIFICATION.json), [детали и ограничения](ONBOARDING_STABILIZATION.md), [аудит](FUNCTIONAL_AUDIT.md), [отдельный APK-отчёт](ANDROID_UI_BUILD.json).

Никакого доступа к реальной пользовательской IndexedDB, оплачиваемых AI-запросов, скачивания модели/эмулятора, коммита/публикации проекта. APK компилируется существующим SDK/JDK и тем же ключом; versionCode повышен, appId/HTTPSorigin сохранены. Чистое восстановление выполняется в новой временной папке с verify/13archive tests доnpmci, затемTS/unit/Android build иproduction smoke. COMPLETE означает целостность упаковки, не физический Android-тест.

### Следующее действие — только пользовательская приёмка
Установить обновление поверх прежней APK, проверить данные, IME/safe-area/Back/rotation/lifecycle, слышимость и кадры на телефоне. Устройство/эмулятор не подключены: статус «не удалось проверить», не «работает». Инструкция вONBOARDING_STABILIZATION.md. Не начинать новые языки/модели/аккаунты/нативный inference без следующего задания.

## Исторический checkpoint — не текущее состояние

Текущий этап21октября2026: по прямому решению пользователя продукт теперь **CodePath**, текущая сборка — **Alpha1**, package `codepath@0.3.2-alpha.1`, Android versionCode30202/versionName0.3.2-alpha.1. УбранаAI-метка из логотипа/ARIA/названий/HTML, обновлены npm lock/Android label и имя APK (`CodePath-alpha.apk`). Никакой новой функциональности и заявления о готовом встроенном Android-ИИ.

Совместимость: прежние applicationId `dev.codepath.ai.preview`, Java namespace, ключ подписи, HTTPS-origin и IndexedDB `codepath-ai` сохранены намеренно; внешние CodePathAI-resources/builds/snapshots не перемещаются. Старые APK/архивы не удаляются. Новая сборка должна обновлять старую, а не устанавливаться отдельным профилем. На реальном устройстве update/IME/lifecycle/память пока не проверены; не обещать перенос/синхронизацию сПК. Результаты свежих проверок — новый CHECKS/COMPLETE, чистое восстановление — RESTORE_REPORT. После выдачи Alpha APK остановиться для пользователя.

Изменены UIбрендинг, index.html/package/lock, Android label/version/Gradle-name, scripts/android outputname/report, branding/unit/browser regressions и текущие документы. Runtime/Worker/CSP/Qwen/Vulkan/learning/storage-модели и данные не менялись. Подтверждение приложения какAlpha — решение пользователя, не причина приписывать ему несуществующие возможности. Исторические записи ниже относятся к предыдущим этапам.

---

## История: Android Preview и сохранение незавершённой практики

21 октября2026. Package0.3.2, Android version0.3.2-android-preview.1/code30201/dev.codepath.ai.preview. Это первая тестовая автономная APK по отдельному запросу пользователя, не завершённаяv0.3.3/Alpha/WindowsEXE. Существующее приложение/данные не пересоздавались; Python Worker/sandbox/CSP, Windows Qwen/Vulkan и схема IndexedDB не переписывались.

## Что сделано теперь
- После явного согласия пользователя скачаны официальные SDK/Gradle с проверкой SHA, установлены толькоSDK36/build-tools35/platform-tools. JDK21 выбран для этого процесса, системнаяJava8/PATH не менялись. Никакой многогигабайтной модели/эмулятора не скачивали.
- Java-оболочкаWebViewAssetLoader с постояннымHTTPSorigin, локальнымиMonaco/wasm/stdlib/шрифтами; никаких file://, nativeJSbridge, Internet/storage/camera/mic-разрешений. AndroidX добавляет только собственное signature-permission. React и runtime прежние. AndroidBack поддержан через dispatcher; ручной recovery при остановке renderer; backup/transfer исключены.
- Настоящая debug APK11155197байт, SHA22ba77dbfb544d4cfaf66c14c5898499ba878dc58667b6f0537626876035f13b. Путь: C:/Users/Лёша/Downloads/CodePathAI-builds/2026-10-21T07-25-15.571Z_android-preview_QU159n/CodePathAI-android-preview.apk. Рядом APK_BUILD_REPORT/SHA256SUMS. Gradle39с после исправленияBack,3Java-теста/lint0errors2warnings/подписьv2 прошли. Первая компиляция выявилаGestureBackNavigation — не подавляли, исправили.
- В Android нет встроенногоИИ/генерации/синхронизации/файловогоэкспорта. API честно platform-unsupported; экспортные действия скрыты тольковAPK. НаПК всё сохранено. Android получает свой профиль, данныеПК не переносятся автоматически.
- Полный before-archive выявил реальный старый баг возврата к незавершённой ветке. Введено необязательное practiceOpenedAt/событие открытия практики; это не достижение. Два настоящих branch-сценария32.4/32.5с и10unit прошли; теория/понимание остаются обязательными, код/история не удалены.

## Проверки и честные границы
Production HTTPS-ассеты в изолированном Chromium прошли19с: onboardingPython/теория/вопрос/3настоящихупражнения/Run/Check/неправильныйкод/reload/черновик/обетемы/390px/0внешнихзапросов. Это НЕ Android WebView, эмулятор или физический телефон. Java policy проверяет origin/path/MIME; aapt2 проверил merged APK/resources. APK прошёл компиляцию/подпись, но установка/IME/lifecycle/OSkill/Back/память/нативные сетевые пробы и физический звук не проверены. Нужен пользовательский тест на телефоне. Совместимость4ГБRAM не обещана.

До новых Android-изменений полностью зелёный UX ZIP ecb30788 сохранён; перед архитектурой создан before-android-offline-apk_e40462c5 с SHA d0a5ebfbef75fc2e8b3008d08afd6f011468ff5c804c0ed1a053719a98d67f0a. Последний архив содержит FAILED e2e ветки и не считается готовым этапом. Свежий итоговый builder обязан заново выполнить typecheck,229unit/integration,build,98browser,13archive; результаты толькоCHECKS/COMPLETE. Чистое восстановлениеZIP в новой папке с verify/13archive до npmci, TS/unit/build/production smoke и повторной Androidсборкой фиксируется RESTORE_REPORT рядом сZIP. Не редактировать исходники во время проверок.

## Продолжение
Инструкции и ограничения — ANDROID.md; дорожнаякарта/аудит обновлены. SDK/Gradle/ключ подписи/модель/APK не входят в исходныйZIP, android Java/XML/Gradle и scripts/android/scripts/snapshots входят и тестируются. Debugключ хранится локально вне проекта; для дальнейших Previewобновлений его не удалять. Передавать ZIP вместе сPROJECT_STATE/README_FOR_CHATGPT, а APK отдельно. Восстанавливать только в новую папку, не поверх рабочего проекта/данных.

После COMPLETE/restore остановиться для пользовательской установки. Запрос AndroidAPK не разрешает дальнейшую разработкуLLM/nativeрелиза автоматически. Не коммитить/не публиковать/не менять реальный профиль. Перед disconnected-provider full e2e останавливать только собственный embeddedbackend; затем вернуть проверенный Vulkanсервер без новойAIгенерации и без выводаsessionсекретов.

---

## Исторические записи предыдущих UX-проверок

Продолжение проверки 21 октября 2026: предыдущий итоговый builder был прерван вместе с хостом инструментов до упаковки. Живых процессов проверок не осталось; успешный результат не предполагается. Архив app-motion-menus-live-editor_e9cc53e2 сохранён как FAILED по CHECKS (устаревший locator сброса), а не выдан за готовый этап. После исправления locator три сценария сброса прошли отдельно. Запускается новый штатный builder со всеми пятью проверками; окончательные результаты и проверка чистого восстановления будут находиться рядом с новым ZIP в CHECKS.json и RESTORE_REPORT.json.

Свежий полный прогон 21 октября выявил временный контраст 4.24:1 у выбранного акцента при переходе светлая→тёмная: текст уже сменился, а фон ещё интерполировался. Архив 07-42-43.249_editor-verified_68e6401d также сохранён с FAILED e2e; слово verified в label не заменяет CHECKS. Теперь applyAppearance при смене темы/акцента завершает только цветовые CSS-переходы до следующего кадра. Движение, свечение, волны и обычные действия не отключаются. Добавлены два unit-теста и проверка отсутствия промежуточных цветовых переходов во всех 16 сочетаниях палитр. Восемь целевых browser-проверок (два последовательных повтора, обе темы/ПК/телефон, реальные кадры, OFF/reduced motion, axe) прошли 58.7с; десять целевых unit и TypeScript тоже прошли. Далее новый полный builder: ожидаемый набор 221 unit / 97 browser / 12 archive; результаты не считаются пройденными до нового CHECKS.

20 октября 2026. Package0.3.2; ограниченное UX-продолжение, не весь v0.3.3 и не Alpha. До изменений создан COMPLETE before-motion-menus-editor_0c43e119 (SHA d1bad8a8d30e4780ee564ea1166be326c6af6322efd53ae3923d614048c3c9ee), свежие215unit/93e2e/12archive/TS/build; e2e805263мс.

Уже существовали: все палитры/три встроенных UI-шрифта, реальные параметры Monaco (baseline28px/JetBrains/50px), authored Python/web уроки, локальные черновики/IndexedDB, серверные генерационные jobs, Qwen/Vulkan. Это не добавлено заново и не переписано.

Теперь: текст при переходах сохраняет контраст; host-контейнеры Monaco/iframe остаются неподвижными (световой отклик), чтобы не перехватывать клики. Остальные поверхности получают bounded событийный motion110/300/560мс на маршрутах, теории, новых упражнениях, реальных run/check/results/success/lesson + CSS раскрытие справочника/подсказок/прогресса и OFF/reduced motion. Доступный Select на native Popover сначала проверен в оформлении, затем в редакторе: клавиатура, touch, top-layer, scroll/viewport, обе темы. Массивного редакторского раздела в Settings больше нет; «Шрифт и вид» у Python/web/dynamic/draft-кода открывает панель с живым примером и свёрнутыми дополнительными параметрами. Шрифт программы независим от UI. Разные короткие звуки run/check, категории/presets сохранены; web/dynamic/выбор навыка используют gesture preparation. Основной редактор не размонтируется при открытии панели.

Факты: 25 целевых browser вместе зелёные3.5мин; первый клик при недоступной IndexedDB отдельно прошёл3раза подряд; три упражнения Python/перезагрузка проверены. Реальные кадры Главной40/400мс/матрицы теории/успеха, realAudioContext частоты/старый Analyser, Monaco26/28px +52/50px, keyboard/axe/open menus1440/390/320px/обе темы, old drafts/history и reset-regressions в полном прогоне.54 критических исходника runtime/storage/learning/server/shared editor совпадают с before.219unit/TS/build/12archive проходили отдельно; финальные актуальные результаты только в CHECKS/COMPLETE и RESTORE_REPORT нового ZIP.

Обычный текст не editable, designModeoff, user-selectauto; выделение работает. Курсор обычного текста в чистом Chrome не воспроизведён. Проверка F7/браузерной настройки описана в MOTION_MENUS.md со ссылкой на Chrome; реальный браузерный профиль не читали. Никакого CSS-запрета выделения/скрытия всех caret.

Первый полный прогон остановлен до ZIP для исправления доступного имени кнопки, контраста во время эффекта и первого клика в web-предпросмотр после прокрутки.25 regression и3повтора затем зелёные; это отражено в MOTION_MENUS_VERIFICATION. Окончательная истина — новый полный CHECKS/COMPLETE.

Ограничения: физические динамики/реальный Android/iOS/ручной screen-reader не подтверждены. Старые select вне оформления/редактора пока системные. Native Popover требует современного движка. Оставшиеся AI quality/timeout/retention/multi-tab ограничения прежние. Без paidAPI, новой модели, сброса данных, коммитов и публикации. Общий deadline snapshot e2e20мин с прежними test timeouts учитывает новый97-сценарный набор, не отключает проверки.

Следующему ИИ: прочитать AGENTS, VISION, ROADMAP, MOTION_MENUS.md, MOTION_MENUS_VERIFICATION.json и свежие COMPLETE/CHECKS/RESTORE_REPORT. ZIP распаковывать только в новую папку, не поверх проекта/данных. Модели/ключи остаются вне архива. Не менять sandbox/CSP/хранилище ради оформления. После этого этапа — остановка для пользовательского теста. Ниже историческое состояние сохранено без переписывания.

# CodePath AI — цельные палитры, шрифты и отклик нажатий

20 октября2026, текущий appearance-checkpoint существующей v0.3.2. Это не завершённая v0.3.3/Alpha. Проект/учебные данные не пересоздавались. Python-runtime, серверные AI-jobs, Vulkan, проверка заданий и IndexedDB-схема не переписывались. Коммитов/публикации/платных запросов нет.

## Исходное состояние и причина работы
После проверенного navigation-generation-editor-hotfix_c31228f2 (ZIP c4061229cb430cc6201c1f9856f83245cdbc08faa9ab8cc18e6afa41913dc331) пользователь подтвердил исправление профиля/темы и попросил убрать зелёные остатки в светлой теме, добавить красивые реальные UI-шрифты, более разнообразные звуки и выразительные анимации нажатий.

В свежем синтетическом Chrome baseline light/violet сохранил зелёные bg246,247,242/sidebar238,240,233. UI-font chooser отсутствовал. При этом настройки Monaco уже реально меняли size28px и JetBrains Mono — не объявлять всю старую редакторскую настройку сломанной или добавленной заново. Перед архитектурой создан COMPLETE before-appearance-feedback_7262ea05, ZIP3ae9ad645cf7912b55b520177d5c979abfcf78edd1c0e3d1d5fd2edf80d11bc9,209unit/89browser/12snapshot/TS/build.

## Реализовано теперь
- Восемь палитр централизованно меняют поверхности и текст/границы/hero/акценты в обеих темах. Светлый Ирис теперь bg247,245,250/sidebar240,236,244. Темы Monaco строятся из тех же токенов. Смысловые ошибки/синтаксис/страница ученика не перекрашиваются бессмысленно.
- Отдельные UI-font/body/heading/weights: System, Manrope, Golos Text, Comfortaa. Три настоящих variable TTF с кириллицей,550748байт, закреплённые SHA/commit и OFL notices в public/fonts. Приложение не ходит в CDN. Шрифт кода независим. Предпросмотр настоящего Monaco в настройках, временный текст без записи в drafts; font loading/remeasureFonts после смены семейства.
- Уровни motion minimal/standard/rich + прежний master. Настоящий brightness/одна или две волны на trusted action-кликах; нет layout scale управляющего элемента. Overlay не перехватывает фокус/нажатия. Не более12 анимаций, cleanup; master OFF/reduced motion отменяют эффекты, без бесконечного requestAnimationFrame. Видимый образец завершения/прогресса.
- Три оригинальных звуковых пресета soft/glass/arcade, master/volume0–100%, отдельные learning/interactions. Defaults masterOFF/interactionsOFF сохраняют прежнюю тишину. Context resume ждётся в Прослушать, максимум8голосов,55ms throttling, скрытая вкладка/набор кода без звука. При закрытом AudioContext сбрасываются voice/cooldown clocks. Статус предпросмотра не обещает слышимость физических динамиков.
- Добавочные поля прежнего appearance.version1 нормализуются безопасно, DB/ключи не менялись. Стандартное оформление меняет только theme/appearance, не редактор/историю/код. Полный reset продолжает очищать всё через существующие barriers.

## Фактические проверки и границы
75критических исходников runtime/storage/learning/server и useSourceDraft побайтно совпадают с before-snapshot; серверные тесты шрифтов исключены из этого неизменяемого набора. APPEARANCE_VERIFICATION.json:16комбинаций actual background/sidebar; реальные font-family/кириллические ширины324.18/336.00/383.47; редактор28px/JetBrains и сохранённые черновики; actual motion transform40/300ms;15быстрых кликов, click-through, off/reduced motion; настоящий Web Audio/Analyser с ненулевыми сэмплами, все3пресета,20%gain во время звучания, mute/0%, reload/без звука ввода. Новый точный label locator сначала не находил wrapped select: добавлены explicit accessible labels. Idle getter AudioParam сохранял0.35 при корректных target0.2; отдельное воспроизведение показало0.200017 при звуке, поэтому тест измеряет активный граф. Эти ранние красные проверки не скрываются и не выдаются за дефект самого регулятора.

Свежие typecheck/215unit прошли. Сборка прошла до дополнительной lifecycle-правки звука; итоговый builder заново выполняет всеgates. Четыре новых browser повторно прошли23.5s,11связанных editor/navigation/variants прошли в соседнем прогоне; финальная истина215/93/12 только CHECKS.json/COMPLETE. После ZIP нужны verify/12snapshot из пустой новой папки до node_modules, npmci/TS/unit/build и production smoke; RESTORE_REPORT рядом с архивом фиксирует выполнение, не намерение.

Физическая слышимость/Android/iOS не проверены. Нет customHEX/systemtheme/density/glass-toggle/UI-size/fullRUEN/import/native-build. Нет обещания общей AI-педагогической корректности. Задача не расширяет курсы/интерпретаторы/авторизацию и не объявляет весьv033 завершённым. Предыдущие ограничения генерации/timeout/30min retention/whole-profile conflicts остаются как в GENERATION_HOTFIX.md.

## Инструкции следующему ИИ
Прочесть AGENTS/PRODUCT_VISION/ROADMAP, затем актуальные APPEARANCE/APPEARANCE_VERIFICATION/FUNCTIONAL_AUDIT/USER_DATA и CHECKS/COMPLETE/RESTORE_REPORT последнего снапшота. Не принимать исторические таблицы ниже за текущий статус. Проверять реальные CSS/сигнал/кадры, не только settings. Не тестировать сброс/seed на реальном браузерном профиле. Не менять исходники во время Playwright/builder. Не трогать runtime ради оформления. Перед disconnected-provider e2e остановить только свой local backend, после вернуть npm run server:embedded с проверенным Vulkan-пакетом. Ресурсы модели остаются вне ZIP.

Остановиться для пользовательского тестирования палитр/типографики/нажатий. Только по следующему запросу расширять UX/локализацию/учебный AI-маршрут. Не восстанавливать архив поверх текущего проекта и не удалять старые snapshots.

---

## Исторический контекст предыдущего checkpoint

# CodePath AI — навигация, фоновые задачи, Vulkan и редактор

20 октября2026. Стабилизационный checkpoint существующей v0.3.2; не завершённая v0.3.3/Alpha/native-релиз. Проект не пересоздан, package.json.version остаётся0.3.2. Исходники/пользовательские данные не восстанавливались из старого архива, коммитов/публикации нет.

## Сначала прочитать
AGENTS.md, PRODUCT_VISION.md, ROADMAP.md, NAVIGATION_STABILIZATION_REQUIREMENTS.md, GENERATION_HOTFIX.md, HOTFIX_VERIFICATION.json, FUNCTIONAL_AUDIT.md, USER_DATA.md, DYNAMIC_LEARNING.md, EMBEDDED_AI.md, SNAPSHOTS.md. Последний пользовательский приоритет — стабильная навигация/один профиль, доведение прежнего hotfix, проверенный COMPLETE. Следующие большие функции отдельно, не объявлять их готовыми.

## Откуда продолжали
Предыдущий COMPLETE: C:/Users/Лёша/Downloads/CodePathAI-snapshots/2026-10-20_16-23-25.497_MSK_v0.3.2_embedded-ai-verified-slice_ca5bdad0, SHA c0431aa36ccfc3f0285500afeac52a81efdffefae814ab3dd930dff1725e41dc. Там197 unit/76 browser/12 snapshot; CPU Qwen был настоящим, генерация отменялась при уходе со страницы.

Перед архитектурой текущей работы создан свежий COMPLETE:
C:/Users/Лёша/Downloads/CodePathAI-snapshots/2026-10-20_17-06-23.381_MSK_v0.3.2_before-generation-hotfix_75d09cb2
ZIP SHA 17d617e8016d8c1db03a24748a3188104af1a7375925864611303e1a256612b6. Свежие197/76/12, typecheck/build, e2e682467мс. Старые копии не удалены.

## Что уже существовало и сохранено
Три Python-урока, шесть web-уроков, теория/вопросы/три упражнения/помощь/закрепление, навыки/цели/маршруты/исторические завершения, семьшаблонов/14готовыхвариантов/Creator и старые AI-программы. Настоящие Pyodide opaque iframe/Worker/CSP, HTML/CSS/JS и песочницы. Original dynamic curricula/материалы, bounded formula-python контракт с реальным preflight и честный unavailable. Monaco12–28px/шрифты/параметры, темы/четыре акцента. IndexedDB/Profile v1 и прежние epoch/reset barriers.

Каталог20/custom в этой рабочей копии ранее не найден; пользователь не знает другую копию. Имеющийся каталог сохранён без второго реестра. Ни один язык не добавлен автоматически.

## Что изменено теперь
- Progress больше не показывает чужую форму выбора направлений/настроек. Собственный гостевой пустой экран, без login/onboarding guard. Фактический неожиданный URL-редирект на исходном коде не воспроизведён; визуальная подмена воспроизведена и исправлена.
- Единственная desktop-аватарка в footer, gear рядом. Верхняя панель сохраняет тему/фразу о практике, наmobilegear без дубликата. Интересы — полезная сводка; sidebar прокручивается при малой высоте. Logo использует accent-токены.
- navigation.ts содержит общие href/page mapping. App не выбирает другой раздел по отсутствию интересов/аккаунта. Завершённая AI-задача не перехватывает актуальный hash другой страницы.
- GenerationJobs в server, общий существующий provider/validation/quota. POST/GET/DELETE /api/tutor/jobs/UUID, owner capability + server session/Origin, дедупId/активного контекста,8записей/64kresult/30минTTL/одинmodelslot/12час/30день/120sdeadline. Серверная память ограничена, истории на диске нет; restart/TTL — ошибка, не автоматический повтор.
- GenerationProvider над страницами: независимый журнал source:generation:jobs-v1 в прежнем drafts store, Web Locks, восстановлениеGET после reload, реальный preflight до публикации. Уход со страницы/фоновая вкладка не отменяют модель. При повторном preflight не создаётся новыйAI-запрос.
- Cancel/revoke/reset: tombstone против позднегоPOST, неподтверждённая отмена не публикует материал, consent проверяется также по сохранённому профилю между вкладками. При конфликте профиля отказ вместо молчаливого затирания. Полный multi-tab merge всего приложения не сделан.
- Dynamic редактор: явная блокировка до вопроса/недостающего receipt, кнопка к вопросу, настоящий scroll/focus из теории/результата. До чтения старого draft ввод закрыт. Main.py/Run vs Check объяснены. Runtime не переписан.
- Отдельный pinned Vulkan b11753 runtime,31exe/DLL, собственный approved process сoffline/no-agent/private loopback/env. ВесаCPU переиспользованы NTFS hardlink, оригинал не менялся; OpenMP notice добавлен. Default launcher выбирает одобренный Vulkan-пакет при наличии, CPU выбирается явно через CODEPATH_MODEL_RESOURCES. Никакого cloud fallback/download без действия.

## Реальные измерения и AI-проверка
ЭтотПК: Ryzen7 8700F/32GB/Radeon RX7700XT, driver32.0.32015.2008. Qwen3-4B Q4_K_M2.497GB, прежние ctx8192/batch256/ubatch64/threads4/parallel1 и token limits. GPU log: Vulkan0 AMD RX7700XT,37/37layers offloaded. Настоящая CPU программа40.967с/материал52.876с; GPU два последовательныхrounds:5.781/5.527с и8.006/7.868с. Startup4.890сCPU/4.378сGPU (первый8.125с). Не контролировались OS caches/полностью одинаковый текст; не обещать гарантированные6–7x в каждой теме.

CPUpeakWorkingSet4.132GB; GPU2.976GB, privateCommitдо4.188GB, выборочная VRAM3.844GB. PrivateCommit не физическаяRAM, GPU/RAM нельзя складывать как расход всего приложения. Continuous peakVRAM/Android4GB не измерены.

HOTFIX_VERIFICATION.json сохраняет CPU/GPU/живойUI/отдельныйcaptured replay/неуспешнуюисторию. Полный последний живой UI использовал2настоящихлокальныхAI-запроса: onboardingPython→разделы/тема→программа→Прогресс/reload→принятие→материал→reload→вопрос→редактор→stdout→неверный/верныйкод→обычнаяпесочница→mobile/reload→Прогресс. Название/outcome одной темы явно уточнены в UI до принятия для проверяемой числовой практики. Три сохранённых реальных CPU/GPU материала отдельно прошли Python examples/reference/negative/alternative/SyntaxError без новыхAI-запросов. ОплаченныхAPI-запросов0.

Ранний live UI run упёрся в locator, другой не дождался публикации уже полученного ответа; его точная причина не установлена из прежней скудной диагностики. Это не скрыто и не объявлено магически исправленным. Теперь скрипт сохраняет raw synthetic output/локальные ошибки, есть отдельный reload-during-preflight regression и успешный полный живой run. Общий педагогический/source-grounding QA остаётся; модель может создать плохой/недоступный материал, guards не должны ослабляться.

## Проверки и артефакты
Свежий typecheck,209 unit/integration, build и25целевыхbrowser прошли. Затем добавлен skip-link regression, тоже прошёл. Один Windows PowerShell integration занял5.8s и превысил общий5s test timeout: только этому внешнему тесту20s, subprocess15s/всеassertions сохранены; повтор209 прошёл.

Итоговый builder заново выполняет все пять gates; ожидаемые209unit/89e2e/12snapshot, фактическая истина только CHECKS.json/COMPLETE.json. После ZIP — verify и12snapshot из новой пустой папки без node_modules, затем npmci/typecheck/unit/build и production smoke. RESTORE_REPORT.json рядом с ZIP подтверждает фактический результат, не старое намерение. Снапшот не содержит .env/IndexedDB/весов/бинарников/node_modules/dist/других архивов.

Все браузеры и destructive reset тесты новые синтетические, реальная пользовательская IndexedDB/вкладка не использовалась. Native model/ресурсы отдельно в C:/Users/Лёша/Downloads/CodePathAI-native-resources/windows-qwen3-4b-q4km-vulkan. После restore задайте этот абсолютный путь явно; временная копия не содержит весов.

## Продолжение и ограничения
Передать ZIP + этотSTATE + GENERATION_HOTFIX + CHECKS + COMPLETE + RESTORE_REPORT вместе. ПроверитьпапкупоLATEST.json, не восстанавливать поверх текущих файлов. Остановить только собственный запущенныйbackend передdisconnected-provider e2e; не завершать чужиеNodeпроцессы. Не менять исходники во времяPlaywright/builder.

Дальше, только отдельным этапом после пользовательскойпроверки: AI-маршрут какосновнаяточка, модули~15уроков/5–10упражнений сновыми независимымиконтрактами, реальныеформаты/адаптация/добровольноерасписание; отдельныеUIшрифты/целостныепалитры/локализация/audio/motion. Не приписывать это нынешней boundedformula-практике. Другиеязыки безисполнителя неготовы, самостоятельность/теория/помощьразныефакты.

Нет общегофактчекинга, fullimport/multitabmerge/полногоdynamicchat, полнойRU/EN UI, nativehost/signing/EXE/APK/AndroidJNI/4GBdeviceproof. СтарыеhistoricalV033REQUIREMENTS/roadmapсохранены. Не объявлять этотcheckpoint завершённойv0.3.3 илиAlpha.

