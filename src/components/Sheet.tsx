import { t } from "../i18n/locale";
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useExitPresence } from '../appearance/use-exit-presence';

export function Sheet({ open, title, onClose, children, footer, iconClose = false, headerless = false, className = '' }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; iconClose?: boolean; headerless?:boolean; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const present = useExitPresence(open);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const element = dialog.current;
    if (!present || !element) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, [present]);
  return present ? createPortal(<dialog ref={dialog} className={'sheet ' + className} aria-labelledby={headingId}
    data-closing={!open || undefined} inert={!open} onCancel={(event) => { event.preventDefault(); if (open) close.current(); }}>
    {headerless ? <><h2 id={headingId} className="visually-hidden">{title}</h2><button type="button" className="icon-button profile-floating-close" aria-label={t("Закрыть: ") + title} onClick={onClose}><X size={18}/></button></> : <header className="sheet-heading"><h2 id={headingId}>{title}</h2><button type="button" className={iconClose ? "icon-button sheet-close-icon" : "button button-ghost"} aria-label={t("Закрыть: ") + title} onClick={onClose}><X size={18} aria-hidden="true" />{!iconClose && t("Закрыть")}</button></header>}
    <div className="sheet-content">{children}</div>
    {footer && <footer className="sheet-footer">{footer}</footer>}
  </dialog>, document.body) : null;
}
