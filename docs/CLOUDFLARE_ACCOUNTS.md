# Вход и ИИ на `cpdth.pages.dev`

Для Pages Production нужны D1 binding `DB` с миграцией `workers/migrations/0001_accounts.sql` и Workers AI binding `AI`. Привязки начинают действовать только после нового deployment.

Переменные Production (секреты вводятся только в Cloudflare, не в Git):

| Функция | Переменные | Настройка провайдера |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID` | Web OAuth client, разрешённый JavaScript origin `https://cpdth.pages.dev` |
| GitHub | `CODEPATH_GITHUB_CLIENT_ID`, `CODEPATH_GITHUB_CLIENT_SECRET` | Callback `https://cpdth.pages.dev/api/accounts/github/callback` |
| Discord | `CODEPATH_DISCORD_CLIENT_ID`, `CODEPATH_DISCORD_CLIENT_SECRET` | Redirect `https://cpdth.pages.dev/api/accounts/discord/callback`, scope `identify` |
| Почта через Resend | `CODEPATH_RESEND_API_KEY`, `CODEPATH_EMAIL_FROM`, `CODEPATH_EMAIL_CODE_SECRET` | Проверенный домен отправителя; ключ с правом отправки. `CODEPATH_EMAIL_CODE_SECRET` — случайный секрет для подписи кодов, не API-ключ. |
| ИИ | `CODEPATH_TUTOR_SESSION_SECRET` | Случайный секрет подписи короткоживущих сессий; Workers AI binding `AI` |

Входы остаются раздельными по неизменному ID провайдера. Автоматической привязки нескольких способов входа к одному профилю нет: вход через Google и Discord создаст два отдельных аккаунта, даже если адрес почты совпадает. Гостевой профиль отдельно; данные текущего браузера не удаляются.

Проверка после публикации: `/api/accounts/config` должен показывать доступность каждого способа; `/api/tutor/status` — `configured: true`. Затем вход/выход для каждого провайдера, сохранение и повторное чтение прогресса, реальный ответ `/api/tutor`. Одних флагов конфигурации недостаточно для утверждения, что всё работает.
