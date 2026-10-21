import type { ModelLocation, TutorStatus } from '../ai/contracts';
import { Button } from './ui';

export function modelLabel(kind?: ModelLocation | null) {
  return kind === 'local' ? 'локальная модель' : kind === 'cloud' ? 'облачная модель · OpenAI' : 'провайдер не указан';
}

export function AiConnection({ status, refresh, checking = false }: { status: TutorStatus; refresh?: () => void; checking?: boolean }) {
  return <div className="ai-connection">
    <p role="status">{status.available ? 'Подключение: ' + modelLabel(status.providerKind) : 'ИИ-наставник пока не подключён'}</p>
    {status.engine === 'embedded' && <p>Встроенный движок llama.cpp. Пакет модели проверяется локально; приложение не скачивает модель и не обращается к облаку.</p>}
    {status.engine === 'embedded' && status.state === 'model-loading' && <p>Проверяем пакет и загружаем модель. Через несколько секунд проверь подключение снова.</p>}
    {status.engine === 'embedded' && ['bundle-missing', 'bundle-invalid', 'platform-unsupported', 'engine-failed', 'engine-stopped'].includes(status.state ?? '') && <p>Встроенный ИИ недоступен: пакет модели, платформа или запуск не прошли проверку. Подготовленные уроки работают. Это ещё не готовая нативная сборка.</p>}
    {status.state === 'invalid-configuration' && <p>Проверь серверные настройки провайдера. Секреты вводятся только в локальный .env, не в приложение.</p>}
    {status.state === 'server-unavailable' && <p>Локальный сервер не ответил. Запусти LM Studio и включи сервер в разделе Developer.</p>}
    {status.state === 'model-missing' && <p>Выбранная в настройках сервера модель не найдена. Загрузи её в LM Studio самостоятельно и проверь ID. Приложение ничего не скачивает.</p>}
    {status.available && <p>{status.providerKind === 'local' ? 'Выбранная модель видна локальному серверу. Это ещё не проверка её ответа. Запрос пойдёт в выбранный локальный движок на этом компьютере; его сетевые и журнальные настройки нужно проверять отдельно.' : status.providerKind === 'cloud' ? 'Облачный провайдер настроен, но доступность и квота выяснятся при запросе. Запрос может расходовать квоту аккаунта.' : 'Сервер не сообщил тип провайдера. Перед отправкой уточни его настройки.'}</p>}
    {refresh && <Button variant="ghost" disabled={checking} onClick={refresh}>{checking ? 'Проверяю подключение…' : 'Проверить подключение'}</Button>}
  </div>;
}
