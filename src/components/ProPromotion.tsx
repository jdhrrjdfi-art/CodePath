import { useEffect, useState } from 'react';
import { BookOpenCheck, CalendarDays, ChevronRight, Clock3, FlaskConical, Gauge, Gem } from 'lucide-react';
import { useAccounts } from '../accounts/account-context';
import { Sheet } from './Sheet';

export function ProPromotion() {
  const [open, setOpen] = useState(false);
  const accounts = useAccounts();
  const active = accounts.user?.tier === 'pro';
  const [hourly, setHourly] = useState<{used:number;limit:number;resetAt:number|null}|null>(null);
  const [now, setNow] = useState(performance.now());
  const [serverClock, setServerClock] = useState<{at:number;received:number}|null>(null);
  useEffect(() => {
    if (!open || !active) return;
    const controller = new AbortController();
    const refresh = () => { setNow(performance.now()); fetch('/api/tutor/status', {signal:controller.signal,cache:'no-store'}).then(response=>response.ok?response.json():null).then(value=>{
      if (!controller.signal.aborted) { setHourly(value?.hourly && Number.isFinite(value.hourly.used) && Number.isFinite(value.hourly.limit) && value.hourly.limit>0 ? value.hourly : null); if(Number.isFinite(value?.serverNow))setServerClock({at:value.serverNow,received:performance.now()}); }
    }).catch(()=>{}); };
    refresh(); const timer = window.setInterval(refresh, 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [open, active]);
  const percent = hourly ? Math.max(0, Math.min(100, Math.round((hourly.limit-hourly.used)/hourly.limit*100))) : null;
  const resetMinutes = hourly?.resetAt && serverClock ? Math.max(0, Math.ceil((hourly.resetAt-serverClock.at-(now-serverClock.received))/60000)) : null;
  return <>
    <button className="pro-sidebar-trigger" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Gem size={18} aria-hidden="true"/><span>CodePath Pro</span><ChevronRight size={16} aria-hidden="true"/></button>
    <Sheet open={open} onClose={() => setOpen(false)} title={active ? 'Управление CodePath Pro' : 'CodePath Pro'} className="pro-promotion-sheet" iconClose headerless>
      <div className="pro-promotion">
        <div className="pro-modal-heading"><span className="pro-modal-symbol"><Gem size={23}/></span><h2>CodePath <span>Pro</span></h2><p>Больше возможностей для обучения</p></div>
        {active ? <div className="pro-status"><strong>Подписка активна</strong><span><CalendarDays size={16}/>Без срока окончания · тестовый доступ</span></div> : <div className="pro-promotion-price"><strong>350 ₽</strong><span>/ месяц</span></div>}
        {active && <div className="pro-modal-budget"><div><span><Gauge size={17}/>Часовой лимит ИИ</span><strong>{percent === null ? '—' : `${percent}%`}</strong></div><div className="sidebar-limit-track" role="progressbar" aria-label="Остаток часового бюджета" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0}><span style={{width:`${percent ?? 0}%`}}/></div><small><Clock3 size={15}/>{resetMinutes === null ? 'Данные о восстановлении недоступны' : `До восстановления ${resetMinutes} мин`}</small></div>}
        <h3>Доступно сейчас</h3><div className="pro-benefits"><div><Gauge size={18}/><span>Часовой бюджет ИИ в 5 раз больше</span></div><div><BookOpenCheck size={18}/><span>Расширенная аналитика обучения</span></div></div>
        <h3>В разработке</h3><div className="pro-benefits is-planned"><div><FlaskConical size={18}/><span>Ранний доступ к бета-обновлениям</span></div><div><Gem size={18}/><span>Продвинутые модели ИИ</span></div></div>
        {!active && <><button className="button button-primary" type="button" disabled={Boolean(accounts.user)} aria-disabled={Boolean(accounts.user)} onClick={() => { setOpen(false); accounts.open(); }}>{accounts.user ? 'Оформить подписку' : 'Войти для оформления'}</button><small>Скоро доступно. Платежи не подключены.</small></>}
      </div>
    </Sheet>
  </>;
}
