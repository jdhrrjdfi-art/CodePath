import { useEffect, useRef } from 'react';

// Only snowfall and finger strokes invalidate the narrow strip above the dock.
export function DockSnow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const dock = canvas.previousElementSibling;
    const flakes = document.querySelector('.app-backdrop .winter-snow');
    const ctx = canvas.getContext('2d');
    if (!dock || !ctx || !flakes) return;
    let heights = new Float32Array(0);
    let width = 0, frame = 0, pointer = -1, lastX = 0;
    const spray: {x:number;y:number;vx:number;vy:number;size:number}[] = [];
    function render() {
      frame = 0;
      const c = ctx!;
      c.clearRect(0,0,width,28);
      const gradient = c.createLinearGradient(0,18,0,28);
      gradient.addColorStop(0,'#ffffff');
      gradient.addColorStop(.7,'#e0f3ff');
      gradient.addColorStop(1,'#97bcd6aa');
      c.fillStyle = gradient;
      c.beginPath();
      c.moveTo(0,28);
      for (let i = 0; i < heights.length; i++) {
        const next = heights[i+1] ?? heights[i];
        c.quadraticCurveTo(i*2,28-heights[i],i*2+1,28-(heights[i]+next)*.5);
      }
      c.lineTo(width,28);
      c.fill();
      for (let i = spray.length-1; i >= 0; i--) {
        const p = spray[i];
        c.fillStyle = 'rgba(234,248,255,'+Math.min(1,p.size)+')';
        c.beginPath();
        c.arc(p.x,p.y,p.size,0,2*Math.PI);
        c.fill();
        p.x += p.vx; p.y += p.vy; p.vy += .16; p.size -= .05;
        if (p.size < .1 || p.y > 28) spray.splice(i,1);
      }
      if (spray.length) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(render); }
    function resize() {
      const rect = dock!.getBoundingClientRect();
      const next = Math.max(0,Math.round(rect.width-64));
      if (!next) {canvas.hidden = true;return;}
      canvas.hidden = false;
      canvas.style.bottom = (innerHeight-rect.top-1)+'px';
      canvas.style.width = next+'px';
      (flakes as HTMLElement).style.setProperty('--snow-base',(innerHeight-rect.top)+'px');
      if (next === width) return;
      width = next;
      const ratio = Math.min(2,devicePixelRatio);
      canvas.width = width*ratio; canvas.height = 28*ratio;
      ctx!.setTransform(ratio,0,0,ratio,0,0);
      const old = heights;
      heights = Float32Array.from({length:Math.ceil(width/2)},(_,i) =>
        old.length ? old[Math.floor(i*old.length/Math.ceil(width/2))] :
        Math.max(0,2.4+1.45*Math.sin(i*.22)+.7*Math.cos(i*.54)+Math.random()*.7));
      sweptAt = new Float64Array(heights.length);
      schedule();
    }
    const ball = document.createElement('span');
    ball.className = 'dock-snowball';
    ball.setAttribute('aria-hidden','true');
    canvas.after(ball);
    let mass = 0, direction = 1, turn = 0;
    let flight:Animation | undefined;
    let sweptAt = new Float64Array(0);
    ball.hidden = true;

    function land(event: Event) {
      if ((event as AnimationEvent).animationName !== 'winter-snowfall' || !width || canvas.hidden) return;
      const flake = event.target as HTMLElement;
      const x = innerWidth*parseFloat(flake.style.getPropertyValue('--flake-x'))/100 - (innerWidth-width)/2;
      if (x < 0 || x >= width) return;
      const radius = 18+Math.random()*15;
      const now = performance.now();
      for (let i=0;i<heights.length;i++) {
        const distance = (i*2-x)/radius;
        if (Math.abs(distance)>1 || sweptAt[i]>now) continue;
        const limit = 11.5 + Math.sin(i*.17) + Math.sin(i*.051)*1.3;
        const depth = (1+Math.cos(Math.PI*distance))*.5;
        heights[i] += depth*Math.max(0,1-heights[i]/limit)*(4.5+Math.random()*.6);
      }
      schedule();
    }

    function roll(x:number, bottom:number, delta:number) {
      const radius = Math.min(14,Math.sqrt(mass*.15));
      if (radius < 1) return;
      if (delta) direction = Math.sign(delta);
      turn += delta/radius;
      ball.style.transform = 'translate3d('+ (x-14) +'px,'+(bottom-radius-14)+'px,0) rotate('+turn+'rad) scale('+radius/14+')';
      ball.hidden = false;
    }

    function brush(event: PointerEvent) {
      if (pointer !== event.pointerId) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX-rect.left;
      if (event.clientY < rect.top-8 || event.clientY > rect.bottom+6) {lastX=x;return;}
      for (let i=0;i<heights.length;i++) {
        const distance = Math.max(0, Math.min(lastX,x)-i*2, i*2-Math.max(lastX,x));
        if (distance > 19 || !heights[i]) continue;
        if (heights[i] > 1 && spray.length < 50 && Math.random()<.5) {
          spray.push({x:i*2,y:26-heights[i],vx:Math.sign(x-lastX)*Math.random()*2,vy:-1-Math.random()*1.6,size:.7+Math.random()});
        }
        const removed = heights[i]*Math.min(1,(19-distance)/8);
        heights[i] -= removed;
        sweptAt[i] = performance.now()+1100;
        mass += removed*2;
      }
      roll(event.clientX,rect.bottom,x-lastX);
      lastX=x;
      schedule();
    }
    function start(event:PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || canvas.hidden) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.height || event.clientY < rect.top-8 || event.clientY > rect.bottom || event.target instanceof Element && event.target.closest('dialog,.sheet,.mobile-nav')) return;
      if (event.clientX < rect.left || event.clientX > rect.right || !canvas.offsetWidth) return;
      flight?.cancel();
      mass = turn = 0;
      ball.hidden = true;
      pointer=event.pointerId;lastX=event.clientX-rect.left;
    }
    const end = (event:PointerEvent) => {
      if (event.pointerId!==pointer) return;
      pointer=-1;
      if (ball.hidden) return;
      const distance = direction*Math.min(70,Math.max(24,Math.sqrt(mass)));
      const arc = (t:number) => ({
        offset:t, opacity:Math.min(1,(1-t)*2),
        transform:'translate('+distance*t+'px,'+(158*t*t-58*t)+'px) '+ball.style.transform+' rotate('+direction*t*4+'rad)'
      });
      flight = ball.animate([0,.15,.3,.5,.75,1].map(arc),{duration:470,easing:'linear'});
      flight.onfinish = () => {ball.hidden=true;};
    };
    const observer = new ResizeObserver(resize);
    observer.observe(dock);
    window.addEventListener('resize',resize);
    flakes.addEventListener('animationiteration',land);
    window.addEventListener('pointerdown',start,true);
    window.addEventListener('pointermove',brush,true);
    window.addEventListener('pointerup',end,true);
    window.addEventListener('pointercancel',end,true);
    return () => {
      cancelAnimationFrame(frame);
      flight?.cancel();
      ball.remove();
      observer.disconnect();
      flakes.removeEventListener('animationiteration',land);
      (flakes as HTMLElement).style.removeProperty('--snow-base');
      window.removeEventListener('resize',resize);
      window.removeEventListener('pointerdown',start,true);
      window.removeEventListener('pointermove',brush,true);
      window.removeEventListener('pointerup',end,true);
      window.removeEventListener('pointercancel',end,true);
    };
  }, []);
  return <canvas className="dock-snow" ref={ref} aria-hidden="true" hidden/>;
}
