# Вход и синхронизация

## Эксплуатация почтового входа в Pages

Production использует существующие настройки Gmail API, Sendliberty или Resend в секретах Pages; локальный SMTP относится к отдельному серверному запуску. Если Google отклоняет обновление авторизации (`invalid_grant`, `invalid_client`, `unauthorized_client`), код ещё не отправлялся: используется уже настроенный Sendliberty/Resend с тем же одноразовым кодом. После неоднозначного сетевого сбоя отправки Gmail повторная отправка через другой сервис не выполняется, чтобы не дублировать письма.

Наличие настроек в `/api/accounts/config` не доказывает исправность провайдера. В журнале проверять только событие, провайдера, HTTP-статус и классифицированную причину; не писать туда коды, адреса получателей, токены и cookies. Если все настроенные провайдеры отказали, вход не подтверждать и резервирование неудачной отправки освобождать.

При `invalid_grant` токен Gmail необходимо обновить через повторное согласие владельца существующего Google OAuth-приложения, сохранив аккаунты и Client ID. Проверить статус consent screen: в режиме Testing refresh token с Gmail scopes может истекать через 7 дней. [Документация Google](https://developers.google.com/identity/protocols/oauth2). Новый токен хранить только в существующем секрете Pages, не передавать в чат или Git.

Веб-сервер поддерживает вход через Google, код по почте и GitHub. Провайдеры настраиваются на сервере. Приложение Android использует вход по почте через AccountBridge и тот же HTTPS-сервис https://cpdth.pages.dev, что и сайт. Код и сессия проверяются на сервере. Браузерные провайдеры доступны на сайте.

Встроенный ИИ CodePath и личный API используют серверные маршруты /api/tutor через CodePathTutor. Мосты доступны только главному фрейму приложения и используют общее хранилище cookie. Для локальной модели запросы остаются на устройстве. При отключении ИИ приложение отзывает согласие на новые запросы.

Google и GitHub в автономном APK требуют настройки OAuth и безопасного перехода из внешнего браузера обратно в приложение. Сквозная проверка получения письма, входа и повторного запуска на настоящем телефоне ещё не выполнена.

Используйте настройки из `.env.example`. Сервер аккаунтов запускается через `npm run server:accounts` и слушает локальный интерфейс. Для внешнего доступа нужен HTTPS и явно разрешённый origin.

- Google проверяет подпись, получателя и одноразовый nonce.
- Для почты нужны серверные настройки SMTP. Коды имеют ограниченный срок действия и число попыток.
- Для GitHub нужны OAuth Client ID и Client Secret. Callback имеет путь `/api/accounts/github/callback`.

Секреты, базы аккаунтов и ключи подписи хранятся вне Git. Учебные черновики не входят в облачный профиль прогресса; сохранённые проекты песочницы с исходным кодом синхронизируются отдельно через аккаунт. [Данные и приватность](USER_DATA.md)


## Единый профиль на сайте

В профиле доступны интеграции Google, GitHub и Discord. Привязка требует действующей сессии и отдельного подтверждения у провайдера. Повторный вход через привязанный Google или GitHub открывает тот же ID профиля и ту же историю. Совпадение почты или ника само по себе не объединяет аккаунты. Способ входа, уже занятый другим профилем, отклоняется без переноса данных.

OAuth-состояние привязки связано с исходной сессией; выход или смена аккаунта отменяют такую привязку. Роли владельца не переносятся через привязанный способ входа. Токены провайдеров не возвращаются клиенту.

GitHub использует CODEPATH_GITHUB_CLIENT_ID и CODEPATH_GITHUB_CLIENT_SECRET, callback /api/accounts/github/callback. Discord использует CODEPATH_DISCORD_CLIENT_ID и CODEPATH_DISCORD_CLIENT_SECRET, callback /api/accounts/discord/callback, только разрешение identify. Привязка Discord не включает Rich Presence: для статуса занятий нужна отдельная поддерживаемая Discord-интеграция.

Импорт истории доступен гостю и вошедшему пользователю. Он сохраняет текущую учётную запись, ревизию синхронизации, настройку ИИ и согласия; история объединяется без удаления завершённых занятий. Если учётная запись изменилась во время чтения файла, импорт отменяется.

Почтовый адрес запоминается локально только после успешной проверки. Запомненный адрес не является сессией и не заменяет подтверждение после явного выхода.

## Discord callback transport - 22 November 2026

Production VPS connectivity to Discord times out, and its resolver does not resolve the Pages hostname. The existing Pages worker now performs the Discord token/identity exchange. Before exchanging, it calls the account server's prepare endpoint to validate the challenge, state and link session. The worker signs the verified subject with a server-only shared secret, timestamp, state, authorization code and challenge cookie. The backend verifies that proof, rechecks the current session, consumes the challenge and binds the identity to the same account. No provider token is returned to the browser. All worker fetches use manual redirects and fixed endpoints.

CODEPATH_DISCORD_RELAY_SECRET is configured privately on both services; Discord client credentials are also private Pages secrets. The authenticated internal diagnostic endpoint is bounded to 8 KiB and two fixed Discord operations. Never put these values in client environment variables, source, logs or snapshots.

Discord sign-in is available for identities already linked to an existing account. An unknown Discord identity cannot create a new profile. The user confirmed successful linking to their real account after this connectivity correction. No user accounts were removed during this correction.

## Письмо с кодом и аватар отправителя

При входе, повторной отправке и привязке почты клиент передаёт `language` из настроек интерфейса. В `server/login-email.mjs` значение `en` выбирает английский, остальные значения и старые клиенты получают русский. Pages и SMTP используют один шаблон. В каждой части письма ровно один шестизначный код. Текст и HTML начинаются с цифр, чтобы в коротком превью Gmail заголовок не вытеснял код за край экрана. Для логотипа на публичном HTTPS-домене нужен настоящий PNG по пути `/brand/codepath-mail.png`. Проверяйте тип и содержимое ответа, поскольку вместо отсутствующего файла сайт может вернуть главную страницу с HTTP 200.

Поле с `autocomplete="one-time-code"` принимает шесть цифр, код с пробелами или дефисами и текст письма с одним кодом. Gmail сам решает, появится ли в списке писем кнопка «Скопировать код». Проверяйте её отдельно по новому входящему письму в Gmail на Android. Шаблон письма и предпросмотр HTML не подтверждают работу этой кнопки.

`public/brand/codepath-bimi.svg` — подготовленный квадратный SVG Tiny PS без внешних ресурсов, скриптов и сезонного оформления. Он не включён в DNS и не заявлен как действующий аватар. Изображение в HTML-письме также не управляет аватаром списка писем. Google требует для BIMI политику DMARC `quarantine` или `reject` и VMC либо CMC. До включения нужно узнать фактический домен `CODEPATH_EMAIL_FROM`, проверить SPF, DKIM, DMARC и соответствие домена существующим поставщикам, затем оценить сертификат. Секрет с адресом отправителя нельзя выводить в отчёт. Не менять DNS и не покупать сертификат без отдельной проверки. Источники: https://knowledge.workspace.google.com/admin/security/set-up-bimi и https://bimigroup.org/faqs-for-senders-esps/.
