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
    let settling=0, lastFrame=0;
    let width = 0, frame = 0, pointer = -1, lastX = 0;
    const spray: {x:number;y:number;vx:number;vy:number;size:number}[] = [];
    function render(now:number) {
      frame = 0;
      const c = ctx!;
      c.clearRect(0,0,width,64);
      // A strip has no pixels until something actually lands on it. Trace both
      // contours so even the rounded shoulders of the dock can hold snow.
      if (settling>0) {
        // Fixed simulation steps, bounded on low frame rate devices.
        const steps=Math.min(12,Math.max(1,Math.round((now-lastFrame)*.25)));
        for(let i=0;i<steps && settling>0;i++) {
          const moving=settle(heights,flux,Math.max(0,(settling-144)/16));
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
          const y=surface(j)-depth(heights[j]);
          const next=j===last ? surface(j) : surface(j+1)-depth(heights[j+1]);
          c.quadraticCurveTo(j+.5,y,j+1,(y+next)*.5);
        }
        c.save();
        for(let j=last;j>=first;j--) c.lineTo(j,surface(j));
        c.closePath();
        c.fill();
        c.clip();
        c.strokeStyle='rgba(255,255,255,.76)';
        c.lineWidth=2;
        c.stroke();
        c.restore();
      }
      for (let i = spray.length-1; i >= 0; i--) {
        const p = spray[i];
        c.fillStyle = 'rgba(234,248,255,'+Math.min(1,p.size)+')';
        c.beginPath();
        c.arc(p.x,p.y,p.size,0,2*Math.PI);
        c.fill();
        p.x += p.vx; p.y += p.vy; p.vy += .16; p.size -= .05;
        if (p.size < .1 || p.y > 64) spray.splice(i,1);
      }
      if (spray.length || settling>0) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(render); }
    const particles = Array.from(flakes.querySelectorAll<HTMLElement>('i'));
    const targets = new Map<HTMLElement,number>();
    let left = 0, top = 0, viewport = 0;
    function surface(x:number) {
      const edge = Math.max(0,36-Math.min(x+.5,width-x-.5));
      return 28+36-Math.sqrt(Math.max(0,36*36-edge*edge));
    }
    // The last keyframe has no lateral offset. Set its exact contact point
    // from the same pixel column that will later receive this particle.
    function aim(flake:HTMLElement) {
      const size = parseFloat(flake.style.getPropertyValue('--flake-size'));
      const x = Math.floor(viewport*parseFloat(flake.style.getPropertyValue('--flake-x'))/100 + size/2 - left);
      const hit = x>=0 && x<width;
      targets.set(flake,x);
      const y = hit ? top+surface(x)-28-depth(heights[x]) : innerHeight+size;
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
      left = (viewport-next)/2;
      top = nav.offsetTop;
      canvas.style.top = (top-28)+'px';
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
      }
      particles.forEach(aim);
      schedule();
    }
    const ball = document.createElement('span');
    ball.className = 'dock-snowball';
    ball.setAttribute('aria-hidden','true');
    canvas.after(ball);
    let mass = 0, direction = 1, turn = 0;
    let flight:Animation | undefined;
    ball.hidden = true;

    function land(event: Event) {
      if ((event as AnimationEvent).animationName !== 'winter-snowfall' || !width || canvas.hidden || document.hidden) return;
      const flake = event.target as HTMLElement;
      const x = targets.get(flake);
      if (x===undefined) return;
      if (x>=0 && x<width) {
        const size = parseFloat(flake.style.getPropertyValue('--flake-size'));
        deposit(heights,x,size);
        settling=160;
        schedule();
      }
      // Start the next descent without restarting the animation.
      flake.style.setProperty('--flake-x',(Math.random()*100)+'%');
      aim(flake);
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
        const distance = Math.max(0, Math.min(lastX,x)-i, i-Math.max(lastX,x));
        if (distance > 19 || !heights[i]) continue;
        if (heights[i] > 1 && spray.length < 50 && Math.random()<.5) {
          spray.push({x:i,y:surface(i)-2-depth(heights[i]),vx:Math.sign(x-lastX)*Math.random()*2,vy:-1-Math.random()*1.6,size:.7+Math.random()});
        }
        const removed = heights[i]*Math.min(1,(19-distance)/8);
        heights[i] -= removed;
        mass += removed;
      }
      settling=160;
      roll(event.clientX,rect.top+28,x-lastX);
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
    resize();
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
