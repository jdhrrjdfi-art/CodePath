import { useState } from 'react';
import { BookOpenCheck, CalendarDays, ChevronRight, FlaskConical, Gauge, Gem } from 'lucide-react';
import { useAccounts } from '../accounts/account-context';
import { Sheet } from './Sheet';
import { t } from '../i18n/locale';

export function ProPromotion() {
  const [open, setOpen] = useState(false);
  const accounts = useAccounts();
  const active = accounts.user?.tier === 'pro';
  return <>
    <button className="pro-sidebar-trigger" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Gem size={18} aria-hidden="true"/><span>CodePath Pro</span><ChevronRight size={16} aria-hidden="true"/></button>
    <Sheet open={open} onClose={() => setOpen(false)} title={active ? t('Управление CodePath Pro') : 'CodePath Pro'} className="pro-promotion-sheet" iconClose headerless>
      <div className="pro-promotion">
        <div className="pro-modal-heading"><span className="pro-modal-symbol"><Gem size={23}/></span><h2>CodePath <span>Pro</span></h2><p>{t('Больше возможностей для обучения')}</p></div>
        {active ? <div className="pro-status"><strong>{t('Подписка активна')}</strong><span><CalendarDays size={16}/>{t('Без срока окончания · тестовый доступ')}</span></div> : <div className="pro-promotion-price"><strong>350 ₽</strong><span>{t('/ месяц')}</span></div>}
        <h3>{t('Доступно сейчас')}</h3><div className="pro-benefits"><div><Gauge size={18}/><span>{t('Часовой бюджет ИИ в 5 раз больше')}</span></div><div><BookOpenCheck size={18}/><span>{t('Расширенная аналитика обучения')}</span></div></div>
        <h3>{t('В разработке')}</h3><div className="pro-benefits is-planned"><div><FlaskConical size={18}/><span>{t('Ранний доступ к бета-обновлениям')}</span></div><div><Gem size={18}/><span>{t('Продвинутые модели ИИ')}</span></div></div>
        {!active && <><button className="button button-primary" type="button" disabled={Boolean(accounts.user)} aria-disabled={Boolean(accounts.user)} onClick={() => { setOpen(false); accounts.open(); }}>{accounts.user ? t('Оформить подписку') : t('Войти для оформления')}</button><small>{t('Скоро доступно. Платежи не подключены.')}</small></>}
      </div>
    </Sheet>
  </>;
}
