# Рабочая ветка и последний проверенный APK

Текущие исходники: alpha.3 / versionCode30204 с незавершённым optional native assistant. **Новая alpha.3 APK не собрана и не проверена на устройстве.** Последняя выданная проверенная упаковка — alpha.2/30203 из отчёта ANDROID_UI_BUILD.json; это не подтверждение встроенного LLM или физического телефона. Сборка без codepathEmbeddedAi остаётся режимом по умолчанию. Сохраняйте appId, HTTPS-origin, подпись и пользовательскую IndexedDB. Git содержит только build/Java/JNI-исходники, не SDK, модели, сертификаты/ключи или APK. Текущая передача проекта: COLLABORATION.md и PROJECT_STATE.md; ниже история ранее собранных APK.

---

# codepath для Android

## Актуально 21 октября 2026: UI stabilization
Видимые имя/файл — `codepath`/`codepath.apk`, собственная CP-монограмма. Технически 0.3.2-alpha.2/versionCode 30203. Прежние applicationId dev.codepath.ai.preview/ключ/HTTPSorigin/локальная база сохранены; устанавливать **поверх**, не удалять старую версию. Новое оформление/onboarding не добавляет Android-LLM, сетевых разрешений или привилегированного JS bridge.

Фактическая APK/размер/SHA/папка staging и native проверки: [ANDROID_UI_BUILD.json](ANDROID_UI_BUILD.json). [Что изменилось, ограничения и чеклист телефона](ONBOARDING_STABILIZATION.md). Chrome touch/asset-server не является телефоном/эмулятором. Пользователь выбрал самостоятельную приёмку APK; установка/обновление, IME/Back/rotation/lifecycle/динамики/4GBRAM пока не сертифицированы. Старые APK/Drive-копии не удаляются; новая — отдельный privateфайл. Исторические пути ниже не являются последним выпуском.

## История сборок

## Актуальное решение21октября2026
Пользователь назначил текущую сборку **Alpha1** и новое название **CodePath**. Версия `0.3.2-alpha.1`, versionCode30202, имя файла `CodePath-alpha.apk`, установленное название — CodePath. Ниже сохранены фактические результаты предыдущей Preview и её старый путь; они не заменяют новые APK_BUILD_REPORT/CHECKS/COMPLETE.

Android applicationId `dev.codepath.ai.preview`, HTTPS-origin, IndexedDB `codepath-ai` и локальный debug-ключ не меняются: название продукта не должно создавать второй пустой профиль. Устанавливать Alpha поверх старой APK, не удалять приложение. Фактический upgrade/сохранность на устройстве ещё не проверены; равенство сертификата, ID и увеличенный versionCode проверяются при сборке.

Alpha — ранняя тестовая версия с прежними ограничениями: нет встроенного Android-ИИ/генерации/синхронизации/экспорта и физического device-теста. Никаких новых функций в этом переименовании. Полные свежие gates и чистая распаковка фиксируются в новом снапшоте; прежние архивы/APK остаются нетронутыми.

Alpha APK уже скомпилирована: `C:\Users\Лёша\Downloads\CodePathAI-builds\2026-10-21T09-20-53.252Z_android-alpha_b1r0wJ\CodePath-alpha.apk`,11155171байт, SHA256 `1491aa7f4bc5165297742598a22844240fb5070b4f5271f6d8fb632817c72ee0`. Рядом APK_BUILD_REPORT.json и ALPHA_UPGRADE_REPORT.json. Java3unit/lint/подпись прошли22с; aapt2 подтвердил установленное имяCodePath, versionCode30202 и прежний applicationId. Сертификат SHA256 `decad0ea2fc647f4d4d9570f793d4f069311a7981611c357904c3ab3adb8d640` совпадает с Preview, все37ассетов внутриAPK сверены поSHA. Это условия обновления, не доказательство физического upgrade-теста.

Целевые branding/совместимость7unit и2browser прошли: новый логотип/заголовки/Alpha1, прежний профиль сPython послеreload/настроек/веб-песочницы и упакованныеHTTPS-ассеты с настоящими3Python-упражнениями. Новый полный набор230unit/98e2e/13archive ещё выполняется builder, истинный результат толькоCHECKS. Новый APK загружается отдельным файлом в ранее использованный личныйGoogleДиск после проверок; старый файл не перезаписывается и его ссылка относится только кPreview.

## История первой Preview

21 октября 2026. После явного согласия пользователя установлены проверенные по SHA инструменты, **собрана настоящая debug APK**, прошли Java unit, Android lint и проверка подписи. Это тестовая установка, не сертифицированный Android-релиз: физического телефона или эмулятора для проверки не было.

APK: `C:\Users\Лёша\Downloads\CodePathAI-builds\2026-10-21T07-25-15.571Z_android-preview_QU159n\CodePathAI-android-preview.apk`. Размер11155197байт (11.16MB /10.64MiB), SHA256 `22ba77dbfb544d4cfaf66c14c5898499ba878dc58667b6f0537626876035f13b`. Рядом APK_BUILD_REPORT.json и SHA256SUMS.txt. Не заменять бинарник ZIP-архивом исходников.

Для скачивания с телефона в одной сети временно работает `http://192.168.0.11:5175/CodePathAI.apk`. Этот сервис выдаёт только конкретный проверенный APK и checksum, не исходники/профиль/API. После скачивания ПК приложению не нужен; после перезапуска сервиса или изменения IP адрес может измениться. Разрешение на установку из этого источника потребуется подтвердить в Android. Не отключать Play Protect и не обещать совместимость без запуска.

## Границы первой сборки

Тестовая автономная оболочка текущего React-приложения: подготовленные уроки, Monaco, Pyodide/WASM, веб-песочница, локальный прогресс, темы/шрифты/звук/анимации. Не зависит от включённого ПК. Пока это целевой объём, не подтверждённая работа на устройстве.

Встроенный Android-LLM, генерация новых AI-программ, аккаунты, синхронизация и экспорт файлов не реализованы. Экспортные кнопки в Android-варианте скрыты, настройки честно объясняют ограничение. На Web они сохранены. Никаких поддельных AI-ответов или облачного fallback. Готовые локальные задания не требуют модели. Данные браузера ПК остаются на ПК; APK получает отдельный профиль.

## Почему небольшая Java-оболочка

Для первой Android-проверки не нужны Rust, Tauri, Capacitor или новый UI: используются системный WebView, AndroidX Webkit и Activity. Activity добавлена после реальной ошибки lint Android16 для поддерживаемого Back dispatcher, а не ради нового интерфейса. React, редактор, runtime и IndexedDB не заменяются. Этот выбор не объявляет Tauri непригодным для будущих платформ и не решает Android JNI-инференс.

[WebViewAssetLoader](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content) обслуживает упакованные файлы с постоянного HTTPS-origin `https://appassets.androidplatform.net/`, а не через `file://` или удалённый ПК. Это позволяет проверить secure-context APIs, правильные MIME wasm/JS/ZIP и один стабильный origin для IndexedDB.

Manifest не запрашивает Internet, файловые разрешения, камеру или микрофон. Это проверено также в реальном APK через aapt2; AndroidX добавляет только собственное signature-level DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION, не доступ к устройству/сети. Внешние HTTP(S)-ресурсы отклоняются, файловый/content-доступ и mixed content выключены. Нет `addJavascriptInterface`, native JS-моста, запуска внешних приложений или отключения SSL-проверок. Непрозрачные iframe/Worker/CSP исполнителей сохранены. Backup/device-transfer исключены, при остановке renderer предусмотрен экран ручного восстановления без стирания сохранённых данных. Предусмотрены системные insets/IME и Back; их реальное поведение ещё требует Android-проверки.

## Зафиксированные инструменты

- JDK17+; на этом ПК найден Microsoft JDK21, системную Java8 не перенастраиваем.
- [AGP8.13.2 / Gradle8.13](https://developer.android.com/build/releases/agp-8-13-0-release-notes), compile/target SDK36, build-tools35.0.0.
- [AndroidX Webkit1.17.1](https://developer.android.com/jetpack/androidx/releases/webkit), [Activity1.13.0](https://developer.android.com/jetpack/androidx/releases/activity) для [Back dispatcher](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture), JUnit4.13.2 для Java-тестов.
- Минимальный Android API26; требуется современный системный WebView с поддержкой используемых браузерных API. Это не сертификация всех Android8+ телефонов или устройств с4ГБ RAM.
- SDK Command-line Tools Windows15859902: [официальная загрузка](https://developer.android.com/studio#command-tools), SHA-256 `90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a`.

Пользователь явно разрешил загрузку инструментов и принятие SDK-лицензии21октября («А это зачем, ну давай»). Условия: https://developer.android.com/studio/terms. Инструменты находятся вне исходников в `../CodePathAI-native-resources/android-tools-2026-10-21`. Системные Java/PATH не менялись. Большие модели/эмуляторы не загружались. Первая curl-загрузка Gradle остановилась из-за недоступного сервера проверки отзыва сертификата; повтор через Invoke-WebRequest прошёл с обычной TLS-проверкой и сверкой официального SHA. TLS не отключался.

## Подготовка без SDK

`npm run android:prepare` выполняет production build и создаёт новую временную staging-папку вне проекта. Там Android-исходники, `packaged-assets/web`, настоящий wasm/stdlib/Monaco/fonts, лицензии JS-зависимостей, manifest SHA-256 и ANDROID_PREPARATION.json. Оригинальные dist/index.html и исходники не переписываются. `status=prepared-not-compiled` не означает наличие APK.

Первая фактическая подготовка: 37 файлов, 18248749 байт до сжатия. Эти байты не являются размером APK и не включают модель.

## Компиляция после принятия лицензии

Установить командные инструменты из официального источника со сверкой SHA, затем SDK-пакеты `platforms;android-36`, `build-tools;35.0.0`. Принять SDK-лицензию через sdkmanager. Установить Gradle8.13 из [официального дистрибутива](https://gradle.org/releases/) со сверкой опубликованного SHA. NDK/Android Studio для этой оболочки не нужны.

В текущей PowerShell-сессии указать JAVA_HOME (JDK17+), ANDROID_HOME (SDK), CODEPATH_GRADLE_HOME (распакованный Gradle8.13). Затем `npm run android:build`.

Упаковщик собирает в новой ASCII staging-папке, не поверх проекта: assembleDebug, testDebugUnitTest, lintDebug, apksigner verify. При любой ошибке готовый APK не объявляется. Только после успеха создаётся новая папка `../CodePathAI-builds/<дата>_android-preview_<id>/` с APK, SHA256SUMS и APK_BUILD_REPORT.json. Эта последовательность реально выполнена. Первая попытка выявила GestureBackNavigation lint error; устаревший Back заменён на AndroidX dispatcher, ошибка не подавлялась. Повтор прошёл39с, три Java-теста без ошибок; lint0errors/2warnings (необходимый JavaScript и пока русскоязычный аварийный экран). Подпись APK Signature Schemev2 проверена.

Это debug preview `dev.codepath.ai.preview`, versionCode30201, не публичный релиз. Debug-ключ не включается в исходники/снапшот. Сохранять локальный ключ для обновлений Preview; удаление приложения удалит его локальные данные. Переход на будущую production-подпись и перенос данных потребуют отдельной работы.

## Уже проверено и ещё не проверено

TypeScript/build, 16 целевых unit (включая упаковку), 13 archive-тестов прошли. Assets-тесты проверяют точные SHA, неизменность исходников, запрет перезаписи staging, лишних архивов/секретов/моделей и наличие настоящих Python-ресурсов.

Один отдельный production Chromium-тест прошёл за19.0с: фактические упакованные файлы на HTTPS-origin Android, первоначальный выбор Python, теория/вопрос, три настоящих Python-упражнения, Run/Check, отклонение неправильного кода, восстановление кода после reload, отсутствие внешних запросов, обе темы/390px и честно отсутствующие экспортные действия. Это синтетическая маршрутизация браузера, **не Android WebView, не эмулятор и не физический телефон**. Первый запуск нового теста использовал неверный CSS-locator stdout; исправлен на реальный role=log, проверки не ослаблены.

В предварительном before-android-offline-apk_e40462c5 полный e2e обнаружил прежний баг возврата к незавершённой ветке. Опциональная редакторская инструкция ошибочно влияла на выбор экрана. Добавлен необязательный `practiceOpenedAt` и событие посещения практики, не достижение/не попытка. Старые версии данных сохранены. Проверка понимания остаётся обязательной; явный /theory не подменяется редактором. Два полных сценария введение→переменные→вычисления→возврат прошли32.4/32.5с. Первое исправление по наличию записи exercise оказалось недостаточным, окончательное использует факт открытия практики; эта неудачная попытка не скрывается.

Выполнены: Java/Gradle compilation,3Java unit, Android lint, APK signature verification, проверка merged APK manifest/наличия настоящих wasm/stdlib. Не выполнены: установка, физическая клавиатура/IME, lifecycle/relaunch, native network/file-denial probes, память и слышимость Android. Это обязательные пункты до заявления о проверенной на устройствах Alpha. Полные свежие результаты веб-проекта — CHECKS.json итогового снапшота; чистое восстановление — RESTORE_REPORT рядом с ZIP. Они не заменяются прошлыми зелёными проверками.

## Проверка на телефоне

1. Установить Preview и открыть её без включённого ПК/Интернета. Выбрать Python, пройти теорию/вопрос и три упражнения; проверить настоящий stdout и отклонение неправильного кода.
2. В песочнице набрать код экранной клавиатурой, проверить Run/Stop/Check там, где предусмотрено. Проверить шрифты/панель редактора, поворот, Back и обе темы.
3. Закрыть приложение и открыть снова: должны сохраниться черновик и локальные результаты. Удаление APK удалит её данные; импорт/синхронизация не обещаны.
4. При ошибке сообщить модель телефона, Android/WebView-версию, шаг и снимок экрана без личного кода/данных. Не считать успешную сборку доказательством всех этих сценариев.
# Shared-server preparation — 28 October 2026

`npm run android:build` accepts an optional build-time `CODEPATH_SERVER_URL` containing only a canonical HTTPS origin. No address, credential, query or script supplied by downloaded content can select another native server. The configured mode loads that origin and blocks other network origins, cleartext traffic and local file access. It does not attach the local assistant bridge to remote content. With no URL, the previous offline asset origin and storage remain unchanged. Existing application ID and debug signing identity were retained.

Latest preview: `C:/Users/Лёша/Downloads/CodePathAI-builds/2026-10-28T10-35-35.485Z_android-alpha_TP18W0/codepath.apk`, SHA-256 `882c5e92b4e321f63f3087d8678a1e136b87b8547281b2bbb0779043743b742e`. Java unit tests, lint and signature verification passed. Its signing certificate matches the 21 October preview. HTTPS-origin validation and the Android account UI also passed focused tests.

This APK was built with **no shared-server URL**. It is not a connected release and has not been tested on a physical phone. Google sign-in in the remote Android mode remains unfinished and is identified as unsupported rather than showing a broken loading control; email continues to use the existing account service. Public HTTPS deployment, native Google authorization and explicit access/export of older offline-origin data when switching to remote mode remain acceptance gates. No public server or domain was published or purchased.
