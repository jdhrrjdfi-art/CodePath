import { useEffect, useState } from 'react';
import { useInterfaceLanguage } from '../i18n/locale';
import './feedback.css';

export function FeedbackButton() {
  const lang = useInterfaceLanguage();
  const [bot, setBot] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    void fetch('/api/feedback/config', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted && typeof data?.bot === 'string' && /^[a-z][a-z0-9_]{1,28}bot$/i.test(data.bot)) setBot(data.bot);
      })
      .catch(() => {}).finally(() => window.clearTimeout(timer));
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);
  if (!bot) return null;
  return <a className="feedback-launcher" href={'https://t.me/' + bot + '?start=cp_' + lang}
    aria-label={(lang === 'en' ? 'Feedback' : 'Обратная связь') + ' (Telegram)'}
    target="_blank" rel="noopener noreferrer">?</a>;
}
