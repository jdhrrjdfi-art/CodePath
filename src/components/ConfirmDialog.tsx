import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useExitPresence } from '../appearance/use-exit-presence';

// Confirmations keep their last label only during the inert exit. Applying an
// action never waits for animation or leaves a second live submit button.
export function ConfirmDialog({ open, labelledBy, onDismiss, children }: {
  open: boolean; labelledBy: string; onDismiss: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const lastContent = useRef<ReactNode>(null);
  const present = useExitPresence(open, ref);
  useLayoutEffect(() => {
    if (open) lastContent.current = children;
    if (!present) lastContent.current = null;
  }, [open, present, children]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !present) return;
    dialog.showModal();
    return () => dialog.close();
  }, [present]);
  return present ? createPortal(<dialog className="confirm-dialog" ref={ref} aria-labelledby={labelledBy}
    inert={!open} onCancel={event => { event.preventDefault(); if (open) onDismiss(); }}
    onClick={event => {
      if (!open || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onDismiss();
    }}>
    {open ? children : lastContent.current}
  </dialog>, document.body) : null;
}
