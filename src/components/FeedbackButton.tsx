import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useInterfaceLanguage } from '../i18n/locale';
import { Button } from './ui';
import './feedback.css';

const labels = {
  ru: {
    title: 'Обратная связь', close: 'Закрыть', topic: 'Что хочешь отправить?',
    categories: ['Ошибка', 'Предложение', 'Идея функции', 'Отзыв'],
    message: 'Сообщение', copy: 'Скопировать обращение', copied: 'Скопировано',
    manual: 'Выдели и скопируй текст вручную', details: 'Что произошло или что хочется улучшить?',
    offline: 'Telegram пока недоступен. Подготовь текст и скопируй его, чтобы отправить позже',
    privacy: 'Не добавляй пароли, ключи и личные данные',
  },
  en: {
    title: 'Feedback', close: 'Close', topic: 'What would you like to share?',
    categories: ['Bug', 'Suggestion', 'Feature idea', 'Feedback'],
    message: 'Message', copy: 'Copy feedback', copied: 'Copied',
    manual: 'Select and copy the text manually', details: 'What happened or what would you improve?',
    offline: 'Telegram is unavailable. Write and copy your message to send it later',
    privacy: 'Leave out passwords, keys and personal information',
  },
};

export function FeedbackButton() {
  const lang = useInterfaceLanguage();
  const text = labels[lang];
  const [bot, setBot] = useState('');
  const [topic, setTopic] = useState(0);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<'copied' | 'manual' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const draft = useRef<HTMLTextAreaElement>(null);
  const summary = text.categories[topic] + '\n\n' + message.trim();

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    void fetch('/api/feedback/config', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted && typeof data?.bot === 'string' && /^[a-z][a-z0-9_]{1,28}bot$/i.test(data.bot)) setBot(data.bot);
      })
      .catch(() => {}).finally(() => window.clearTimeout(timer));
    const reset = () => {
      dialog.current?.close();
      setMessage('');
      setResult(null);
      setTopic(0);
    };
    window.addEventListener('hashchange', reset);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', reset);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(summary);
      setResult('copied');
    } catch {
      setResult('manual');
      window.requestAnimationFrame(() => draft.current?.select());
    }
  }

  return <>
    {bot
      ? <a className="feedback-launcher" href={'https://t.me/' + bot + '?start=cp_' + lang} aria-label={text.title + ' (Telegram)'} target="_blank" rel="noopener noreferrer">?</a>
      : <button type="button" className="feedback-launcher" aria-label={text.title} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>?</button>}
    <dialog className="feedback-dialog" ref={dialog} aria-labelledby="feedback-title"
      onClose={() => { setMessage(''); setResult(null); setTopic(0); }}>
      <header>
        <h2 id="feedback-title">{text.title}</h2>
        <button type="button" className="icon-button" aria-label={text.close} onClick={() => dialog.current?.close()}><X size={19}/></button>
      </header>
      <p>{text.offline}</p>
      <label>{text.topic}
        <select value={topic} onChange={event => { setTopic(Number(event.target.value)); setResult(null); }}>
          {text.categories.map((category, index) => <option key={index} value={index}>{category}</option>)}
        </select>
      </label>
      <label>{text.message}
        <textarea rows={4} maxLength={3000} placeholder={text.details} autoComplete="off" value={message}
          onChange={event => { setMessage(event.target.value); setResult(null); }}/>
      </label>
      <p>{text.privacy}</p>
      <Button type="button" disabled={!message.trim()} onClick={copy}>{text.copy}</Button>
      <span role="status">{result && text[result]}</span>
      {result === 'manual' && <textarea readOnly ref={draft} rows={4} value={summary} aria-label={text.copy}/>}
    </dialog>
  </>;
}
