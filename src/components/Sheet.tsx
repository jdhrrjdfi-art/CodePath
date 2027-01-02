import { t } from "../i18n/locale";
import { useLayoutEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useExitPresence } from '../appearance/use-exit-presence';

export function Sheet({ open, title, onClose, children, footer, iconClose = false, headerless = false, className = '', mode = 'modal', anchorElement }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; iconClose?: boolean; headerless?:boolean; className?: string; mode?: 'modal' | 'popover'; anchorElement?: HTMLElement|null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const present = useExitPresence(open, dialog);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!present || !element) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    let reposition:(()=>void)|null=null;
    if (mode === 'modal') { document.body.style.overflow = 'hidden'; element.showModal(); }
    else {
      element.show();
      if(anchorElement){
        reposition=()=>{const rect=anchorElement.getBoundingClientRect(),width=Math.min(window.innerWidth-16,Math.max(300,Math.min(340,rect.width+132))),gap=8;element.style.width=`${width}px`;const left=Math.max(8,Math.min(rect.right-width,window.innerWidth-width-8));element.style.left=`${left}px`;element.style.right='auto';element.style.top=`${Math.min(window.innerHeight-element.offsetHeight-8,Math.max(8,rect.bottom+gap))}px`;};
        reposition();window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
        element.dataset.anchored='true';
      }
    }
    const viewport=window.visualViewport;
    const fit=()=>{
      if (!viewport || mode!=='modal') return;
      element.style.setProperty('--dialog-height',viewport.height+'px');
      element.style.setProperty('--dialog-top',viewport.offsetTop+'px');
    };
    fit();
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
    const outside = (event: PointerEvent) => { if (mode === 'popover' && !element.contains(event.target as Node)) close.current(); };
    const escape = (event: KeyboardEvent) => { if (mode === 'popover' && event.key === 'Escape') close.current(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      viewport?.removeEventListener('resize',fit);
      viewport?.removeEventListener('scroll',fit);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      // A non-modal popover may finish closing after focus has moved to another control.
      const focused = document.activeElement;
      const restoreFocus = mode === 'modal' || !focused || focused === document.body || element.contains(focused);
      element.close();
      if(reposition){window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);}
      delete element.dataset.anchored;element.style.removeProperty('left');element.style.removeProperty('right');element.style.removeProperty('top');element.style.removeProperty('width');
      if (mode === 'modal') document.body.style.overflow = overflow;
      if (restoreFocus && previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [present, mode, anchorElement]);
  return present ? createPortal(<dialog ref={dialog} className={'sheet ' + className} aria-labelledby={headingId}
    inert={!open} onCancel={(event) => { event.preventDefault(); if (open) close.current(); }}>
    {headerless ? <><h2 id={headingId} className="visually-hidden">{title}</h2><button type="button" className="icon-button profile-floating-close" aria-label={t("Закрыть: ") + title} onClick={onClose}><X size={18}/></button></> : <header className="sheet-heading"><h2 id={headingId}>{title}</h2><button type="button" className={iconClose ? "icon-button sheet-close-icon" : "button button-ghost"} aria-label={t("Закрыть: ") + title} onClick={onClose}><X size={18} aria-hidden="true" />{!iconClose && t("Закрыть")}</button></header>}
    <div className="sheet-content">{children}</div>
    {footer && <footer className="sheet-footer">{footer}</footer>}
  </dialog>, document.body) : null;
}
