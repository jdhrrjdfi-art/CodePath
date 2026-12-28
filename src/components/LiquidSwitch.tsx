import { useRef } from 'react';
import { springStep } from '../appearance/motion';
import { motionSpeedMultiplier } from '../appearance/motion-presets';

type Props = { label:string; checked:boolean; disabled?:boolean; onChange:(next:boolean)=>void };
type Grab = { id:number; start:number; origin:number; x:number; time:number; dragged:boolean; position:number };

export function LiquidSwitch({label, checked, disabled, onChange}:Props) {
  const grab = useRef<Grab | null>(null);
  const skip = useRef(false);
  const release = (el:HTMLButtonElement, cancel:boolean) => {
    const state = grab.current;
    if (!state) return;
    grab.current = null;
    delete el.dataset.held;
    const thumb = el.firstElementChild as HTMLElement;
    const target = state.position >= 9;
    const next = cancel ? checked : state.dragged ? target : !checked;
    if (!cancel && state.dragged) {
      skip.current = true;
      if (checked !== next) onChange(next);
    }
    const config = document.documentElement.dataset;
    const end = next ? 18 : 0;
    if (config.liquidPress !== 'off' && config.motion === 'on' && config.motionLevel !== 'minimal' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bounce = config.motionStyle === 'spring', float = config.motionStyle === 'airy';
      const duration = (bounce ? 415 : float ? 365 : 285) * motionSpeedMultiplier(config.motionSpeed);
      const frames = Array.from({length:25}, (_,i) => {
        const t = i/24;
        const x = i === 24 ? end : end + springStep(state.position-end,0,t,bounce?11:8,bounce?.56:float?.78:.94).offset;
        const stretch = Math.sin(Math.PI*t) * (bounce?.18:float?.1:.06);
        return {transform:'translate3d('+x+'px,0,0) scale('+(1+stretch)+','+(1/(1+stretch))+')'};
      });
      thumb.animate(frames,{duration,easing:'linear',id:'codepath-switch'});
    }
    thumb.style.removeProperty('transform');
  };
  return <button className="toggle liquid-switch" type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled}
    onPointerDown={e=>{
      if (!e.isPrimary || e.button !== 0) return;
      const el=e.currentTarget;
      skip.current=false;
      el.setPointerCapture(e.pointerId);
      const thumb=el.firstElementChild as HTMLElement;
      const origin = new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41;
      thumb.getAnimations().forEach(a=>a.cancel());
      thumb.style.transform='translate3d('+origin+'px,0,0)';
      grab.current={origin,id:e.pointerId,start:e.clientX,x:e.clientX,time:e.timeStamp,dragged:false,position:origin};
      el.dataset.held='';
    }}
    onPointerMove={e=>{
      const s=grab.current;
      if (!s || s.id !== e.pointerId) return;
      const dx=e.clientX-s.start;
      if (!s.dragged && Math.abs(dx)<4) return;
      s.dragged=true;
      const speed=Math.min(.18,Math.abs(e.clientX-s.x)/Math.max(8,e.timeStamp-s.time)*.22);
      s.x=e.clientX; s.time=e.timeStamp;
      s.position=Math.min(18,Math.max(0,s.origin+dx));
      const config=document.documentElement.dataset;
      const elastic=config.motion==='on' && config.motionLevel!=='minimal' && config.liquidPress!=='off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const stretch=elastic?1+speed:1;
      (e.currentTarget.firstElementChild as HTMLElement).style.transform='translate3d('+s.position+'px,0,0) scale('+stretch+','+(1/stretch)+')';
    }}
    onPointerUp={e=>{if(grab.current?.id===e.pointerId)release(e.currentTarget,false);}}
    onLostPointerCapture={e=>{if(grab.current?.id===e.pointerId)release(e.currentTarget,true);}}
    onPointerCancel={e=>release(e.currentTarget,true)}
    onClick={e=>{if(!skip.current || !e.detail)onChange(!checked);skip.current=false;}}>
    <span aria-hidden="true"/>
  </button>;
}
