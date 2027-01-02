import { useLayoutEffect, useRef } from 'react';

import { motionTiming } from '../appearance/motion-presets';

export type SetupScene = {
  kind: string;
  title: string;
  language?: string;
  origin?: DOMRect;
  reveal: () => void;
  finish: () => void;
};

const examples: Record<string, string[]> = {
  web: ['<main>', '  <nav />', '  <h1>CodePath</h1>', '  <button>Start</button>', '</main>'],
  apps: ['App {', '  Header()', '  Chart(data)', '  Feed(items)', '}'],
  ai: ['import numpy as np', '', 'x = np.arange(12)', 'y = model.predict(x)', 'plot(x, y)'],
  graphics: ['const mesh = new Cube()', '', 'scene.add(mesh)', 'mesh.rotateY(time)', 'render(scene)'],
  games: ['if (player.onGround) {', '  player.jump()', '}', '', 'world.update(dt)'],
  systems: ['services:', '  app:', '    replicas: 3', '    port: 8080', '    network: private'],
  embedded: ['void setup() {', '  pinMode(LED, OUTPUT);', '}', '', 'digitalWrite(LED, HIGH);']
};
const programs = new Map(Object.entries({
  python: ['from turtle import *','for i in range(12):','    circle(55)','    right(30)'],
  javascript: ['const y = t =>','  90 - 180 * Math.abs(','    Math.sin(t * 3 * Math.PI)','  )','drawBall(x, y(t))'],
  typescript: ['type Bars = number[]','const data: Bars =','  [4, 8, 6, 10, 7]','chart.draw(data)'],
  java: ['int[] a = {5, 2, 4, 1, 3};','Arrays.sort(a);','display(a);'],
  rust: ['let teeth = 12;','for i in 0..teeth {','    gear.add_tooth(i);','}','gear.rotate(angle);'],
  go: ['for i := 0; i < 3; i++ {','    go send(ch, i)','}','receive(ch)'],
  kotlin: ['val cards = listOf(','  "UI", "Data", "Core"',')','cards.forEach { stack(it) }'],
  c: ['unsigned mask = 1;','for (int i=0; i<8; ++i) {','  display(mask);','  mask <<= 1;','}'],
  'c++': ['Polygon hexagon(6);','hexagon.rotate(angle);','window.draw(hexagon);'],
  'c#': ['var orbit = new Orbit();','orbit.Radius = 100;','orbit.Update(time);'],
  bash: ['mkdir -p app/{src,tests}','touch app/src/main.sh','tree app'],
  ruby: ['5.times do |i|','  gem = Diamond.new(i)','  gem.draw','end'],
  swift: ['let wave = xs.map { x in','  sin(x + phase)','}','plot(wave)'],
  dart: ['final now = DateTime.now();','clock.draw(now.hour,','  now.minute, now.second);'],
  php: ['<?php','$data = ["ok" => true];','echo json_encode($data);'],
  julia: ['θ = 0:0.05:6π','r = 6 .* θ','plot(r .* cos.(θ),','     r .* sin.(θ))'],
  r: ['x <- 1:24','y <- x + rnorm(24, 0, 3)','plot(x, y)','abline(lm(y ~ x))'],
  lua: ['love.graphics.circle(','  "fill", x, y, 84',')','drawShadow(phase)'],
  haskell: ['fib = 0 : 1 : zipWith (+)','  fib (tail fib)','main = print (take 8 fib)'],
  elixir: ['send(worker, :ping)','receive do','  :pong -> :ok','end']
}));
const clamp = (v:number) => Math.max(0,Math.min(1,v));
const ease = (v:number) => 1 - (1-clamp(v)) ** 3;
type Point = [number, number];

// The editor and the drawing share one clock, including when the user changes motion speed.
function renderer(canvas: HTMLCanvasElement, scene: SetupScene) {
  const ctx = canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if (!ctx) return;
  const compact = canvas.clientHeight > canvas.clientWidth;
  const width = compact ? 420 : 880, height = compact ? 548 : 400;
  const ratio = Math.min(1.5, (devicePixelRatio || 1) * canvas.clientWidth / width);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.scale(canvas.width/width,canvas.height/height);
  const light = document.documentElement.dataset.theme === 'light';
  const ink = light ? '#172b2a' : '#f3faf4', base = light ? '#f6faf8' : '#091512';
  const accent = getComputedStyle(canvas).color;
  const blue = light ? '#176e92' : '#72e5ec', gold = light ? '#9f5015' : '#ffcb83';
  const grid = light ? '#123d3824' : '#cafcf227';
  const language = scene.language;
  const program = examples[scene.kind] ?? programs.get(language ?? '') ?? ['input → process', 'process → result'];
  const total = program.join('\n').length;
  const box = (x:number,y:number,w:number,h:number,r:number,color:string) => {
    ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  };
  const line = (points:Point[],color:string,weight=2) => {
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();
    points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));ctx.stroke();
  };
  const dot = (x:number,y:number,r:number,color:string) => box(x-r,y-r,r*2,r*2,r,color);
  const glow = (x:number,y:number,r:number,color:string) => {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    ctx.save();ctx.globalAlpha=.22;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore();
  };
  const print = (text:string,x:number,y:number,size:number,color:string,max=width) => {
    ctx.fillStyle=color;ctx.font='600 '+size+'px Consolas, monospace';ctx.fillText(text,x,y,max);
  };
  ctx.lineJoin='round';ctx.lineCap='round';
  // Prepaint the soft lighting and dot grid once, outside the animation loop.
  const staticLayer=document.createElement('canvas');
  staticLayer.width=canvas.width;staticLayer.height=canvas.height;
  ctx.fillStyle=base;ctx.fillRect(0,0,width,height);
  glow(width*.82,height*.6,width*.55,accent);
  line([[0,58],[width,58]],grid,1);
  print(scene.title,26,37,21,ink,width-122);
  [accent,blue,gold].forEach((color,i)=>dot(width-72+18*i,30,4,color));
  ctx.save();
  ctx.translate(compact ? 210 : 658,compact ? 395 : 228);
  if(compact) ctx.scale(.91,.91);
  for(let x=-190;x<=190;x+=20) for(let y=-130;y<=130;y+=20) dot(x,y,1,grid);
  ctx.restore();
  const cache=staticLayer.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!cache)return;
  cache.drawImage(canvas,0,0);
  return (progress:number) => {
    const t=clamp((progress-.1)/.78);
    const p=ease((t-.08)*1.6);
    ctx.drawImage(staticLayer,0,0,width,height);
    const mid = compact ? 161 : 228;
    let chars = Math.floor(total*clamp(t*1.45));
    const top = mid - (program.length-1)*16;
    program.forEach((row,i)=>{
      const y=top+i*32;
      print(String(i+1).padStart(2,'0'),24,y,15,grid);
      if(chars<0) return;
      let x=62;
      const visible=row.slice(0,chars);
      for(const token of visible.split(/("[^"]*"?|\b(?:const|new|void|if|import|as|class|return)\b|[<>{}()])/g)){
        const color=token.startsWith('"')?gold:/^[<>{}()]$/.test(token)?blue:/^(const|new|void|if|import|as|class|return)$/.test(token)?accent:ink;
        print(token,x,y,19,color);x+=ctx.measureText(token).width;
      }
      if(chars<=row.length || (i===program.length-1 && t<.95)) box(x+3,y-16,2,20,1,accent);
      chars-=row.length+1;
    });
    ctx.save();
    ctx.translate(compact ? 210 : 658,compact ? 395 : 228);
    if(compact) ctx.scale(.91,.91);
    ctx.globalAlpha=p;
    ctx.scale(.84+.16*p,.84+.16*p);
    if(scene.kind==='web'||scene.kind==='apps'){
      const phone=scene.kind==='apps',w=phone?150:332,h=phone?268:218;
      ctx.translate(-w/2,-h/2);
      box(-2,-2,w+4,h+4,phone?26:16,grid);box(0,0,w,h,phone?24:14,base);
      if(phone) box(52,9,46,6,3,grid);
      else [gold,blue,accent].forEach((color,i)=>dot(18+i*13,16,3.5,color));
      box(14,32,(w-28)*p,84,10,grid);
      if(phone){
        for(let i=0;i<8;i++){
          const bar=(26+Math.sin(i*2)*13+i*4)*ease((t-.13-i*.04)*4);
          box(25+i*13,105-bar,8,bar,3,accent);
        }
      }else{
        print('CodePath'.slice(0,Math.floor(t*20)),30,84,30,ink);
        box(235,60,66*ease((t-.35)*5),28,8,accent);
        line([[262,70],[267,75],[262,80]],base);
      }
      for(let i=0;i<3;i++){
        const show=ease((t-.32-i*.09)*4);
        const x=phone?14:14+i*104,y=phone?127+i*42:128;
        box(x,y+20*(1-show),phone?w-28:96,(phone?35:75)*show,8,grid);
        box(x+10,y+12,60*show,4,2,i===1?blue:accent);
        box(x+10,y+23,42*show,3,2,grid);
      }
    } else if(scene.kind==='games'){
      for(let j=0;j<2;j++) for(let i=0;i<4;i++){
        const x=240-((i*130+90*t*(j+1))%520);
        line([[x-75,78],[x,-45+j*47+i*6],[x+75,78]],grid);
      }
      const jump=clamp((t-.21)/.63), x=-158+310*t;
      const y=66-142*4*jump*(1-jump);
      line([[-180,80],[-65,80],[-65,114]],accent,4);
      line([[44,114],[44,80],[185,80]],accent,4);
      if(t<.52){
        glow(0,-76,54,gold);line([[0,-91],[11,-76],[0,-61],[-11,-76],[0,-91]],gold,4);
      }else for(let i=0;i<12;i++){
        const r=83*ease((t-.52)*3);
        dot(r*Math.sin(i*.524),-76+r*Math.cos(i*.524),4*clamp((.93-t)*3),gold);
      }
      box(x-14,y-14,28,28,6,accent);box(x+4,y-7,5,7,1,base);
    } else if(scene.kind==='graphics'){
      const a=t*2.7, c=Math.cos(a),s=Math.sin(a);
      const vertices=Array.from({length:8},(_,i):Point=>{
        const x=i&1?1:-1,y=i&2?1:-1,z=i&4?1:-1;
        const d=z*c-x*s, scale=78/(1+(d*.88+y*.47)*.13);
        return [(x*c+z*s)*scale,(y*.88-d*.47)*scale];
      });
      vertices.forEach(([x,y],i)=>{
        for(const bit of [1,2,4]) if(!(i&bit)){
          const [u,v]=vertices[i|bit], k=ease((t-.06*i)*4);
          line([[x,y],[x+(u-x)*k,y+(v-y)*k]],bit===2?blue:accent,2.5);
        }
        dot(x,y,4,ink);
      });
    } else if(scene.kind==='ai'){
      const values=[.18,.23,.4,.35,.31,.51,.68,.69,.58,.79,.75,.96];
      const points:Point[]=[];
      values.forEach((v,i)=>{
        const x=-165+30*i, h=205*v;
        box(x-8,108-h*ease((t-.04*i)*3),16,h*ease((t-.04*i)*3),4,grid);
        const f=clamp((t*1.34-.14)*11-i);
        if(f>0){
          points.push([x,94-h]);
          if(f<1 && i<11)points.push([x+30*f,94-h+(v-values[i+1])*205*f]);
        }
      });
      if(points.length){
        line(points,accent,3);
        const [x,y]=points[points.length-1];
        glow(x,y,54,blue); dot(x,y,6,blue);
      }
    } else if(scene.kind==='embedded'){
      for(let i=0;i<4;i++){
        ctx.rotate(Math.PI/2);
        for(let pin=-2;pin<=2;pin++){
          const y=pin*16,end=104+(pin%2)*16, f=ease((t-.05*(i+pin+2))*3);
          line([[58,y],[78,y],[end,y*1.7]],grid,3);
          line([[58,y],[58+20*f,y],[58+(end-58)*f,y*(1+.7*f)]],blue);
          dot(end,y*1.7,4,f>.85?accent:grid);
        }
      }
      box(-59,-59,118,118,12,accent);box(-56,-56,112,112,10,base);
      print('CP',-24,12,40,accent);
    } else if(scene.kind==='language' && language && programs.has(language)){
      const tau = Math.PI*2, a = tau*t;
      const polar = (angle:number,r:number):Point => [r*Math.cos(angle),r*Math.sin(angle)];
      const trace = (count:number, point:(i:number)=>Point, color=accent, weight=3) =>
        line(Array.from({length:count+1},(_,i)=>point(i)),color,weight);
      const colors = [blue,accent,gold];
      switch(language){
        case 'python':
          for(let i=0;i<12;i++){
            const f=clamp(t*12-i);
            if(!f) break;
            ctx.rotate(tau/12);
            trace(40,j=>[55-55*Math.cos(tau*j*f/40),55*Math.sin(tau*j*f/40)],colors[i%3],2);
          }
          break;
        case 'javascript': {
          const ball=(u:number):Point=>[300*u-150,90-180*Math.abs(Math.sin(u*3*Math.PI))];
          trace(90,i=>ball(t*i/90),blue);
          dot(...ball(t),14,accent);
          break;
        }
        case 'typescript':
          [4,8,6,10,7].forEach((v,i)=>{
            const h=v*20*ease((t-i*.11)*2);
            box(i*58-136,96-h,40,h,7,colors[i%3]);
          });
          break;
        case 'java':
          [5,2,4,1,3].forEach((v,i)=>{
            const f=ease((t-i*.08)*1.6);
            const x=60*(i+(v-1-i)*f-2),y=(i%2?70:-70)*Math.sin(f*Math.PI);
            dot(x,y,24,colors[v%3]);print(String(v),x-7,y+8,24,base);
          });
          break;
        case 'rust':
          trace(48,i=>polar(i*tau/48+a*.32,i%4<2?109:85),gold,9);
          dot(0,0,54,gold);dot(0,0,31,base);
          break;
        case 'go':
          colors.forEach((color,i)=>{
            const y=i*68-68;
            line([[-140,y],[140,y]],grid,5);
            for(let j=0;j<3;j++) dot(-140+280*ease((t-i*.09-j*.1)*1.6),y,10-j*2,color);
          });
          break;
        case 'kotlin':
          ['Core','Data','UI'].forEach((name,i)=>{
            const y=38-67*i+210*(1-ease((t-i*.18)*2));
            if(y>110)return;
            box(-111,y,222,58,12,colors[i]);print(name,-85,y+37,22,base);
          });
          break;
        case 'c':
          for(let i=0;i<8;i++){
            const on=i===Math.min(7,Math.floor(t*8)),x=125-i*40;
            box(x,-28,34,56,6,on?accent:grid);print(on?'1':'0',x+10,8,23,on?base:ink);
          }
          break;
        case 'c++':
          for(let i=0;i<6;i++)trace(6,j=>polar(j*tau/6+a*.3+i*.12,112-i*15),colors[i%3]);
          break;
        case 'c#':
          dot(0,0,26,gold);
          trace(80,i=>polar(i*tau/80,100),grid);
          dot(...polar(a,100),14,blue);
          ctx.translate(...polar(a,100));dot(...polar(4*a,28),5,accent);
          break;
        case 'bash':
          ['app','├─ src','│  └─ main.sh','└─ tests'].forEach((v,i)=>
            print(v.slice(0,Math.ceil(clamp(t*4-i)*v.length)),-105,i*49-64,25,i===2?gold:accent));
          break;
        case 'ruby':
          for(let i=0;i<5;i++){
            const x=i*62-124,r=29*ease((t-i*.13)*2.4),y=Math.abs(i-2)*34-38;
            line([[x-r,y],[x,y-r],[x+r,y],[x,y+r*1.5],[x-r,y],[x+r,y]],colors[i%3],3);
          }
          break;
        case 'swift':
          trace(100,i=>[3*i-150,85*Math.sin(i*.105+a)],accent,5);
          break;
        case 'dart':
          for(let i=0;i<12;i++) dot(...polar(i*tau/12,108),4,ink);
          line([polar(-1+a*.08,62),[0,0],polar(a,89)],accent,6);dot(0,0,8,gold);
          break;
        case 'php':
          box(-135,-66,270,132,14,grid);
          print('200 OK',-105,-18,21,accent);
          print('{"ok":true}'.slice(0,Math.ceil(11*t)),-105,34,26,ink);
          break;
        case 'julia':
          trace(160,i=>polar(3*a*i/160,113*t*i/160),blue,4);
          dot(...polar(3*a,113*t),9,gold);
          break;
        case 'r':
          for(let i=0;i<24*t;i++)dot(12*i-138,69-i*6+35*Math.sin(i*13.9),5,blue);
          line([[-150,75],[300*ease((t-.5)*2)-150,75-150*ease((t-.5)*2)]],accent,3);
          break;
        case 'lua':
          dot(0,0,84,ink);dot(90*ease(t)-10,-23,82,base);
          dot(65,-67,7,blue);
          break;
        case 'haskell':
          [0,1,1,2,3,5,8,13].forEach((n,i)=>{
            if(t*8>i)print(String(n),i*40-153,53-10*n,23,colors[i%3]);
          });
          break;
        case 'elixir':
          dot(-125,0,28,blue);dot(125,0,28,accent);
          dot(-125*Math.cos(a),57*Math.sin(a),9,gold);
          print(t<.5?':ping':':pong',-34,8,22,ink);
          break;
      }
    } else {
      // Packets traverse the services, or converge into the assistant's reply.
      const servers=scene.kind==='systems';
      const layers=(servers?[1,3,1]:[3,5,4,1]).map((count,i):Point[] =>
        Array.from({length:count},(_,n)=>[i*(servers?137:96)-144,(n-(count-1)/2)*(servers?82:41) - (servers?0:34)]));
      layers.forEach((layer,i)=>layer.forEach(([x,y],n)=>{
        const f=clamp((t-.08-i*.16-n*.017)*3.7);
        for(const [u,v] of layers[i+1]??[]){
          line([[x,y],[u,v]],grid);
          if(f>0 && f<1){
            const px=x+(u-x)*f,py=y+(v-y)*f;
            line([[px-(u-x)*.13,py-(v-y)*.13],[px,py]],blue);
            dot(px,py,2.6,accent);
          }
        }
      }));
      layers.forEach((layer,i)=>layer.forEach(([x,y])=>{
        const color=t>.12+i*.16?accent:grid;
        if(servers){
          box(x-32,y-19,64,38,7,color);box(x-30,y-17,60,34,5,base);
          dot(x-18,y,3,blue);box(x-6,y-2,24,4,2,color);
        }else{
          dot(x,y,8,color);dot(x,y,5,base);
        }
      }));
      if(!servers){
        const f=ease((t-.63)*3.6);
        ctx.globalAlpha=f;
        box(-110,84-11*f,220,52,14,accent);
        print(scene.title,-90,118-11*f,21,base,180);
      }
    }
    ctx.restore();
  };
}

export function SetupFilm({scene}:{scene:SetupScene}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const canvas=ref.current!;
    const main=canvas.nextElementSibling as HTMLElement;
    const root=document.documentElement;
    const timing=motionTiming(root.dataset.motionLevel,root.dataset.motionStyle,root.dataset.motionSpeed);
    const duration=Math.min(3100,Math.max(1500,timing.duration*10));
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const bounds=canvas.getBoundingClientRect();
    const origin=scene.origin;
    const dx=origin ? origin.x+origin.width/2-innerWidth/2 : 0;
    const dy=origin ? origin.y+origin.height/2-innerHeight/2 : 0;
    const scale=origin ? Math.min(1,origin.width/bounds.width) : .68;
    const draw=renderer(canvas,scene);
    let frame=0, swapped=false, done=false, lastFrame=-Infinity;
    const swap=()=>{
      if(swapped)return;
      swapped=true;
      scene.reveal();
    };

    // Only the page and the film are composited. Mount the next grid while the
    // old one is fully hidden, without taking a snapshot of each glass tile.
    const page=main.animate([
      {opacity:1,transform:'none',easing:'ease-in'},
      {opacity:0,transform:'translateX(-28px)',offset:.15},
      {opacity:0,transform:'translate3d(32px,10px,0)',offset:.72,easing:timing.easing},
      {opacity:1,transform:'none'}
    ],{duration,fill:'both'});
    const film=canvas.animate([
      {opacity:0,transform:`translate3d(${dx}px,${dy}px,0) scale(${scale})`,easing:timing.easing},
      {opacity:1,transform:'none',offset:.21},
      {opacity:1,transform:'none',offset:.68,easing:'ease-in'},
      {opacity:0,transform:'scale(1.08)',offset:.83},
      {opacity:0}
    ],{duration,fill:'both'});
    page.id='setup-panels';
    film.id='setup-sequence';
    const finish=()=>{
      if(done)return;
      done=true;
      cancelAnimationFrame(frame);
      swap();
      scene.finish();
    };
    const check=()=>{
      if(document.hidden || reduced.matches || root.dataset.motion!=='on' || root.dataset.motionLevel==='minimal') finish();
    };
    const tick=(now:number)=>{
      const progress=Number(film.currentTime)/duration;
      if(progress>=.27)swap();
      if(progress>=.08 && progress<.83 && now-lastFrame>=15) {
        draw?.(progress/.83);
        lastFrame=now;
      }
      if(!done && progress<.83)frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    const observer=new MutationObserver(check);
    observer.observe(root,{attributes:true,attributeFilter:['data-motion','data-motion-level']});
    reduced.addEventListener('change',check);
    document.addEventListener('visibilitychange',check);
    void page.finished.then(finish,finish);
    return ()=>{
      done=true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduced.removeEventListener('change',check);
      document.removeEventListener('visibilitychange',check);
      film.cancel();
      page.cancel();
    };
  },[scene]);
  return <canvas ref={ref} className="setup-film" data-scene={scene.kind} aria-hidden="true"/>;
}
