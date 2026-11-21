import { t } from '../i18n/locale';
import type { ModelLocation, TutorStatus } from '../ai/contracts';
import { Button } from './ui';

export function modelLabel(kind?: ModelLocation | null, engine?: TutorStatus['engine']) {
  return kind === 'local' ? t('локальная модель') : kind === 'cloud' ? t('облачная модель') + (engine === 'openrouter' ? ' · OpenRouter' : engine === 'cloudflare' ? ' · Cloudflare Workers AI' : engine === 'openai' ? ' · OpenAI' : engine === 'google' ? ' · Google Gemini' : engine === 'anthropic' ? ' · Anthropic Claude' : '') : t('провайдер не указан');
}

export function AiConnection({ status, refresh, checking = false, compact = false }: { status: TutorStatus; refresh?: () => void; checking?: boolean; compact?: boolean }) {
  return <div className="ai-connection" data-available={status.available}>
    <p role="status">{status.available ? t('Подключено: ') + modelLabel(status.providerKind, status.engine) : t('ИИ не подключён')}</p>
    {!compact && <a className="button button-secondary" href="#/settings?section=ai">{t('Настроить ИИ')}</a>}
    {!compact && refresh && <Button variant="ghost" disabled={checking} onClick={refresh}>{checking ? t('Проверяю…') : t('Проверить подключение')}</Button>}
  </div>;
}
