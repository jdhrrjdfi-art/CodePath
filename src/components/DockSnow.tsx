import { useEffect, useRef } from 'react';
import { deposit, depth, settle } from '../appearance/snowdrift';

// Only snowfall and finger strokes invalidate the narrow strip above the dock.
export function DockSnow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const dock = canvas.previousElementSibling;
    const flakes = document.querySelector('.app-backdrop .winter-snow');
    const ctx = canvas.getContext('2d');
    if (!dock || !ctx || !flakes) return;
    let heights = new Float64Array(0), flux = new Float64Array(0);
    let settling=0, lastFrame=0, lastSpray=0;
    let width = 0, frame = 0, pointer = -1, lastX = 0;
    const spray: {x:number;y:number;vx:number;vy:number;size:number}[] = [];
    function render(now:number) {
      frame = 0;
      const c = ctx!;
      c.clearRect(0,0,width,64);
      // Snow rests on the crown, never on the vertical sides.
      if (settling>0) {
        // Fixed simulation steps, bounded on low frame rate devices.
        const steps=Math.min(12,Math.max(1,Math.round((now-lastFrame)*.25)));
        for(let i=0;i<steps && settling>0;i++) {
          const moving=settle(heights,flux,Math.max(0,(settling-144)/16));
          trimEdges();
          if (!moving && settling<=144) settling=0;
          else settling--;
        }
        lastFrame=now;
        particles.forEach(aim);
      }
      const gradient = c.createLinearGradient(0,10,0,30);
      gradient.addColorStop(0,'#fff');
      gradient.addColorStop(.62,'#edf8ff');
      gradient.addColorStop(1,'#adcde4');
      c.fillStyle = gradient;
      // Draw only occupied runs. The same points are used on the underside
      // so an empty strip is actually transparent, including curved edges.
      for(let i=0;i<width;) {
        if (heights[i]<.01) {i++;continue;}
        const first=i;
        while(i<width && heights[i]>=.01) i++;
        const last=i-1;
        c.beginPath();
        c.moveTo(first,surface(first));
        for(let j=first;j<=last;j++) {
          const y=surface(j)-pile(j);
          const next=j===last ? surface(j) : surface(j+1)-pile(j+1);
          c.quadraticCurveTo(j+.5,y,j+1,(y+next)*.5);
        }
        c.save();
        for(let j=last;j>=first;j--) c.lineTo(j,surface(j)+1);
        c.closePath();
        c.fill();
        c.clip();
        c.strokeStyle='rgba(255,255,255,.76)';
        c.lineWidth=2;
        c.stroke();
        c.restore();
      }
      const dt=lastSpray ? Math.min(8,(now-lastSpray)*.06) : 1;
      lastSpray=spray.length ? now : 0;
      for (let i = spray.length-1; i >= 0; i--) {
        const p = spray[i];
        c.fillStyle = 'rgba(234,248,255,'+Math.min(1,p.size)+')';
        c.beginPath();
        c.arc(p.x,p.y,p.size,0,2*Math.PI);
        c.fill();
        p.x += p.vx*dt; p.y += p.vy*dt+.08*dt*dt;
        p.vy += .16*dt; p.size -= .05*dt;
        if (p.size < .1 || p.y > 64) spray.splice(i,1);
      }
      // Clear the last drawn particle even if it expired during this frame.
      if (lastSpray || settling>0) schedule();
      if (document.documentElement.hasAttribute('data-mobile-reveal')) canvas.dispatchEvent(new Event('snowpaint'));
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(render); }
    const particles = Array.from(flakes.querySelectorAll<HTMLElement>('i'));
    const targets = new Map<HTMLElement,number>();
    const crown = 28;
    let left = 0, top = 0, viewport = 0, radius = 36;
    const margin = 21;
    const onTop = (x:number) => x >= margin && x < width-margin;
    function trimEdges() {
      heights.fill(0,0,margin);
      heights.fill(0,Math.max(0,width-margin));
    }
    function pile(x:number) {
      const t = Math.min(1,Math.max(0,(Math.min(x,width-1-x)-margin)/13));
      return depth(heights[x])*t*t*(3-2*t);
    }
    function surface(x:number) {
      const edge = Math.max(0,radius-Math.min(x+.5,width-x-.5));
      return crown+radius-Math.sqrt(Math.max(0,radius*radius-edge*edge));
    }
    // The last keyframe has no lateral offset. Set its exact contact point
    // from the same pixel column that will later receive this particle.
    function aim(flake:HTMLElement) {
      const size = parseFloat(flake.style.getPropertyValue('--flake-size'));
      const x = Math.floor(viewport*parseFloat(flake.style.getPropertyValue('--flake-x'))/100 + size/2 - left);
      const hit = onTop(x);
      targets.set(flake,x);
      const y = hit ? top+surface(x)-crown-pile(x) : innerHeight+size;
      const end = (y+12-size).toFixed(1)+'px';
      if (flake.style.getPropertyValue('--land')!==end) flake.style.setProperty('--land',end);
    }
    function resize() {
      const nav = dock as HTMLElement;
      const next = nav.offsetWidth;
      canvas.hidden = !next;
      if (!next) {
        for (const flake of particles) flake.style.removeProperty('--land');
        return;
      }
      viewport = flakes!.clientWidth;
      const bounds = nav.getBoundingClientRect();
      const field = flakes!.getBoundingClientRect();
      left = bounds.left-field.left;
      top = bounds.top-field.top;
      radius = bounds.height/2;
      canvas.style.setProperty('--snow-crown',crown+'px');
      canvas.style.width = next+'px';
      if (width!==next) {
        width = next;
        const ratio = Math.min(2,devicePixelRatio);
        canvas.width = width*ratio; canvas.height = 64*ratio;
        ctx!.setTransform(ratio,0,0,ratio,0,0);
        const old = heights;
        flux = new Float64Array(width);
        heights = Float64Array.from({length:width},(_,i) =>
          old.length ? old[Math.floor(i*old.length/width)] : 0);
        trimEdges();
      }
      particles.forEach(aim);
      schedule();
    }
    function land(event: Event) {
      if ((event as AnimationEvent).animationName !== 'winter-snowfall' || !width || canvas.hidden || document.hidden) return;
      const flake = event.target as HTMLElement;
      const x = targets.get(flake);
      if (x===undefined) return;
      if (onTop(x)) {
        const size = parseFloat(flake.style.getPropertyValue('--flake-size'));
        deposit(heights,x,size);
        trimEdges();
        if(pointer!==-1 && Math.abs(x-lastX)<48) scatter(lastX,lastX);
        settling=160;
        schedule();
      }
      // Start the next descent without restarting the animation.
      flake.style.setProperty('--flake-x',(Math.random()*100)+'%');
      aim(flake);
    }

    // One stroke covers the entire path between samples, even at low input rates.
    // A stationary finger also clears fresh impacts inside its footprint.
    function scatter(x:number, from:number) {
      const radius=34;
      const lo=Math.min(from,x), hi=Math.max(from,x);
      let changed=false;
      for(let i=Math.max(0,Math.floor(lo-radius));i<=Math.min(width-1,hi+radius);i++) {
        const distance=Math.max(0,lo-i,i-hi);
        if (distance>=radius || heights[i]<=0) continue;
        const fraction=Math.min(1,(radius-distance)/9);
        if (spray.length<88 && heights[i]>.08 && Math.random()<.65) {
          const away=i<x ? -1 : 1;
          spray.push({x:i,y:surface(i)-depth(heights[i]),
            vx:away*(.45+Math.random()*1.45)+Math.max(-1.6,Math.min(1.6,(x-from)*.09)),
            vy:-.65-Math.random()*1.8,size:.65+Math.random()*1.15});
        }
        heights[i]*=1-fraction;
        changed=true;
      }
      if (changed) { settling=160; schedule(); }
    }
    function brush(event: PointerEvent) {
      if (pointer!==event.pointerId) return;
      const rect=canvas.getBoundingClientRect();
      const x=event.clientX-rect.left;
      if(event.clientY>=rect.top-22 && event.clientY<=rect.bottom+12) scatter(x,lastX);
      lastX=x;
    }
    function start(event:PointerEvent) {
      if(!event.isPrimary || event.button!==0 || canvas.hidden || pointer!==-1) return;
      const rect=canvas.getBoundingClientRect();
      if(!rect.height || event.clientX<rect.left-12 || event.clientX>rect.right+12 ||
         event.clientY<rect.top-18 || event.clientY>rect.top+45) return;
      if(event.target instanceof Element && event.target.closest('dialog,.sheet')) return;
      pointer=event.pointerId;
      lastX=event.clientX-rect.left;
      if(event.target===canvas && event.isTrusted && !canvas.hasPointerCapture(pointer))
        canvas.setPointerCapture(pointer);
      scatter(lastX,lastX);
    }
    const end=(event:PointerEvent)=>{if(event.pointerId===pointer)pointer=-1;};
    const cancel=()=>{pointer=-1;};
    window.addEventListener('blur',cancel);
    const observer = new ResizeObserver(resize);
    observer.observe(dock);
    observer.observe(flakes);
    resize();
    window.addEventListener('resize',resize);
    flakes.addEventListener('animationiteration',land);
    window.addEventListener('pointerdown',start,true);
    window.addEventListener('pointermove',brush,true);
    window.addEventListener('pointerup',end,true);
    window.addEventListener('pointercancel',end,true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('blur',cancel);
      observer.disconnect();
      flakes.removeEventListener('animationiteration',land);
      for (const flake of particles) flake.style.removeProperty('--land');
      window.removeEventListener('resize',resize);
      window.removeEventListener('pointerdown',start,true);
      window.removeEventListener('pointermove',brush,true);
      window.removeEventListener('pointerup',end,true);
      window.removeEventListener('pointercancel',end,true);
    };
  }, []);
  return <canvas className="dock-snow" ref={ref} aria-hidden="true" hidden/>;
}
