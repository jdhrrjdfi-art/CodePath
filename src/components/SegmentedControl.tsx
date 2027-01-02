import { useEffect, useRef, type ReactNode } from 'react';
import { useSelectionMotion } from '../appearance/motion';

export function SegmentedControl({ label, value, className, children }: {
  label: string; value: string; className: string; children: ReactNode;
}) {
  const group = useRef<HTMLDivElement>(null);
  useSelectionMotion(group, value, true);
  useEffect(() => {
    const host = group.current!;
    const plate = host.querySelector<HTMLElement>('.segment-indicator')!;
    let drag: { id:number; x:number; y:number; button:HTMLButtonElement; moved:boolean } | undefined;
    let suppress = false;
    function down(event:PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      suppress = false;
      const button = event.target instanceof Element && event.target.closest('button');
      if (!button || button.disabled) return;
      drag = {id:event.pointerId,x:event.clientX,y:event.clientY,button,moved:false};
      button.setPointerCapture(event.pointerId);
      host.dataset.held = '';
    }
    function move(event:PointerEvent) {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
      if (!drag.moved && Math.hypot(dx,dy)<5) return;
      drag.moved = true;
      const rect = host.getBoundingClientRect();
      const x = event.clientX-rect.left-host.clientLeft;
      const y = event.clientY-rect.top-host.clientTop;
      const clamp = (v:number,max:number)=>Math.max(0,Math.min(v,max));
      const left = clamp(x-plate.offsetWidth/2,host.clientWidth-plate.offsetWidth);
      const top = clamp(y-plate.offsetHeight/2,host.clientHeight-plate.offsetHeight);
      host.dataset.sliding = '';
      plate.style.translate = left+'px '+top+'px';
    }
    function finish(event?:PointerEvent) {
      if (!drag || (event && drag.id!==event.pointerId)) return;
      const {moved} = drag;
      drag = undefined;
      delete host.dataset.held;
      delete host.dataset.sliding;
      plate.style.removeProperty('translate');
      if (!moved || event?.type!=='pointerup') return;
      suppress = true;
      const buttons = Array.from(host.querySelectorAll('button'));
      const distance = (b:HTMLButtonElement) => {
        const r=b.getBoundingClientRect();
        return Math.hypot(Math.max(r.left-event.clientX,0,event.clientX-r.right),
          Math.max(r.top-event.clientY,0,event.clientY-r.bottom));
      };
      const target=buttons.sort((a,b)=>distance(a)-distance(b))[0];
      if (target && !target.disabled && distance(target)<24 && target.getAttribute('aria-pressed')!=='true') target.click();
    }
    const cancel=()=>finish();
    function click(event:MouseEvent) {
      if (!suppress || !event.detail) return;
      suppress=false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    host.addEventListener('pointerdown',down);
    host.addEventListener('pointermove',move);
    host.addEventListener('pointerup',finish);
    host.addEventListener('pointercancel',finish);
    host.addEventListener('lostpointercapture',finish);
    host.addEventListener('click',click,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      cancel();
      host.removeEventListener('pointerdown',down);
      host.removeEventListener('pointermove',move);
      host.removeEventListener('pointerup',finish);
      host.removeEventListener('pointercancel',finish);
      host.removeEventListener('lostpointercapture',finish);
      host.removeEventListener('click',click,true);
      window.removeEventListener('blur',cancel);
    };
  }, []);
  const language = className === 'language-switch';
  return <div data-language={language ? value : undefined} className={className + ' segmented-control'} ref={group} role="group" aria-label={label}>
    <span aria-hidden="true" className={language ? 'segment-indicator language-switch-indicator' : 'segment-indicator'} />
    {children}
  </div>;
}
