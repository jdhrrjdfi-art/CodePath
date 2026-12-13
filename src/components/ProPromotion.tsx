import { useState } from 'react';
import { BookOpenCheck, ChevronRight, Gauge, Gem } from 'lucide-react';
import { useAccounts } from '../accounts/account-context';
import { Sheet } from './Sheet';
import { t } from '../i18n/locale';

export function ProPromotion() {
  const [open, setOpen] = useState(false);
  const accounts = useAccounts();
  const active = accounts.user?.tier === 'pro';
  if (!active) return null;
  return <>
    <button className="pro-sidebar-trigger" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Gem size={18} aria-hidden="true"/><span>CodePath Pro</span><ChevronRight size={16} aria-hidden="true"/></button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('Управление CodePath Pro')} className="pro-promotion-sheet" iconClose headerless>
      <div className="pro-promotion">
        <div className="pro-modal-heading"><span className="pro-modal-symbol"><Gem size={23}/></span><h2>CodePath <span>Pro</span></h2><p>{t('Больше возможностей для обучения')}</p></div>
        <div className="pro-status"><strong>{t('Подписка активна')}</strong></div>
        <h3>{t('Доступно сейчас')}</h3><div className="pro-benefits"><div><Gauge size={18}/><span>{t('Часовой бюджет ИИ в 5 раз больше')}</span></div><div><BookOpenCheck size={18}/><span>{t('Расширенная аналитика обучения')}</span></div></div>
      </div>
    </Sheet>
  </>;
}
