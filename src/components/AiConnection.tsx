import { t } from "../i18n/locale";
import type { ModelLocation, TutorStatus } from '../ai/contracts';
import { Button } from './ui';

export function modelLabel(kind?: ModelLocation | null, engine?: TutorStatus['engine']) {
  return kind === 'local' ? t("локальная модель") : kind === 'cloud' ? t("облачная модель") + (engine === 'openrouter' ? ' · OpenRouter' : engine === 'cloudflare' ? ' · Cloudflare Workers AI' : engine === 'openai' ? ' · OpenAI' : engine === 'google' ? ' · Google Gemini' : engine === 'anthropic' ? ' · Anthropic Claude' : '') : t("провайдер не указан");
}

export function AiConnection({ status, refresh, checking = false, compact = false }: { status: TutorStatus; refresh?: () => void; checking?: boolean; compact?: boolean }) {
  const explanation = <>
    {status.engine === 'openrouter' && <>
      <p>{t("Gemma 4 31B через OpenRouter. Только бесплатная модель, без платного переключения.")}</p>
      <p>{status.configured ? t("Ключ настроен; действительность ключа, доступность и квота проверяются при отправке, а не этим статусом.") : t("Вставь ключ в OPENROUTER_API_KEY в локальном .env и перезапусти сервер. Не отправляй ключ в чат.")}</p>
      <p>{t("Обработка и хранение отправленных данных зависят от OpenRouter и провайдера модели.")}</p>
    </>}
    {status.engine === 'cloudflare' && <>
      <p>{t("Qwen3 30B A3B через Cloudflare Workers AI. Модель работает на серверах Cloudflare, не на твоём устройстве.")}</p>
      <p>{status.configured ? t("Реквизиты настроены; действительность ключа, доступность и квота проверяются при отправке, а не этим статусом.") : t("Проверь CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID и подтверждение Workers Free в .env.cloudflare.local. Запуск: npm run server:cloudflare. Ключ не вводится в приложение.")}</p>
      <p>{t("Бесплатная квота ограничена. На Workers Free запросы сверх квоты останавливаются; на платном тарифе возможны расходы. Не меняй тариф без проверки серверной конфигурации. Обработка отправленных данных зависит от правил Cloudflare.")}</p>
    </>}
    {status.engine === 'embedded' && <p>{t('Модель работает на этом устройстве через llama.cpp')}</p>}
    {status.engine === 'embedded' && status.state === 'model-loading' && <p>{t("Проверяем пакет и загружаем модель. Через несколько секунд проверь подключение снова.")}</p>}
    {status.engine === 'embedded' && ['bundle-missing', 'bundle-invalid', 'platform-unsupported', 'engine-failed', 'engine-stopped'].includes(status.state ?? '') && <p>{t("Встроенный ИИ недоступен: пакет модели, платформа или запуск не прошли проверку. Подготовленные уроки работают. Это ещё не готовая нативная сборка.")}</p>}
    {status.state === 'invalid-configuration' && <p>{t("Проверь серверные настройки провайдера. Секреты вводятся только в локальный .env, не в приложение.")}</p>}
    {status.state === 'server-unavailable' && <p>{status.providerKind === 'local' ? t("Локальный сервер не ответил. Запусти LM Studio и включи сервер в разделе Developer.") : t("Сервер CodePath не ответил. Проверь его запуск и подключение к сети.")}</p>}
    {status.state === 'model-missing' && <p>{t("Выбранная в настройках сервера модель не найдена. Загрузи её в LM Studio самостоятельно и проверь ID. Приложение ничего не скачивает.")}</p>}
    {status.available && <p>{status.providerKind === 'local' ? t("Выбранная модель видна локальному серверу. Это ещё не проверка её ответа. Запрос пойдёт в выбранный локальный движок на этом компьютере; его сетевые и журнальные настройки нужно проверять отдельно.") : status.providerKind === 'cloud' ? t("Облачный провайдер настроен, но доступность и квота выяснятся при запросе. Запрос может расходовать квоту аккаунта.") : t("Сервер не сообщил тип провайдера. Перед отправкой уточни его настройки.")}</p>}
  </>;
  const refreshButton = refresh && <Button variant="ghost" disabled={checking} onClick={refresh}>{checking ? t("Проверяю подключение…") : t("Проверить подключение")}</Button>;
  const setupLink = <a className="button button-secondary" href="#/settings?section=ai">{t('Настроить ИИ')}</a>;
  return <div className="ai-connection" data-available={status.available}>
    {(!compact || !status.available) && setupLink}
    <p role="status">{status.available ? (['openrouter', 'cloudflare'].includes(status.engine ?? '') ? t("Настроено: ") : t("Подключение: ")) + modelLabel(status.providerKind, status.engine) : t("ИИ-наставник пока не подключён")}</p>
    {compact ? <details className="tutor-connection-details"><summary>{t("Подключение и приватность")}</summary>{explanation}{refreshButton}{status.available && setupLink}</details> : <>{explanation}{refreshButton}</>}
  </div>;
}
