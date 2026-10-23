import { t } from "../i18n/locale";
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';

export function Sheet({ open, title, onClose, children, className = '' }: { open: boolean; title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, [open]);
  return open ? createPortal(<dialog ref={dialog} className={'sheet ' + className} aria-labelledby={headingId} onCancel={(event) => { event.preventDefault(); close.current(); }}>
    <header className="sheet-heading"><h2 id={headingId}>{title}</h2><button className="button button-ghost" aria-label={t("Закрыть: ") + title} onClick={onClose}><X size={16} />{t("Закрыть")}</button></header>
    <div className="sheet-content">{children}</div>
  </dialog>, document.body) : null;
}
