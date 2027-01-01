import { backgroundParticles, backgroundQuality, particlePosition, type BackgroundParticle, type BackgroundPreset } from './backgrounds';
import {activePaints,type PaletteWaves} from './palette-waves';

export interface BackgroundOptions { preset: BackgroundPreset; accent: string; theme: 'light' | 'dark'; motion: boolean; level: string; transitionDuration?: number }
const channels = (hex: string) => hex.slice(1).match(/../g)!.map(value => parseInt(value, 16));
const color = (rgb: number[], alpha: number) => `rgba(${rgb.join(',')},${alpha})`;

type Hsl = { h: number; s: number; l: number };
type BackgroundPalette = { base: number[]; cool: number[]; warm: number[]; glow: number[]; muted: number[] };
const paletteColors = ['base', 'cool', 'warm', 'glow', 'muted'] as const;
const backgroundPaletteCache = new Map<string, BackgroundPalette>();
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
function toHsl(hex: string): Hsl {
  const [r, g, b] = channels(hex).map(channel => channel / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;
  if (delta) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = ((h * 60) + 360) % 360;
  }
  return { h, s, l };
}
function fromHsl({ h, s, l }: Hsl): number[] {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const section = h / 60, x = chroma * (1 - Math.abs(section % 2 - 1));
  const [r, g, b] = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0] : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma] : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
  const m = l - chroma / 2;
  return [r, g, b].map(channel => Math.round((channel + m) * 255));
}
type Oklab = readonly [number, number, number];
const linearChannel = (value: number) => { const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
function rgbToOklab(rgb: number[]): Oklab {
  const [r, g, b] = rgb.map(linearChannel);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
function oklabToRgb([L, a, b]: Oklab): number[] {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (value: number) => {
    const c = value <= .0031308 ? value * 12.92 : 1.055 * Math.pow(Math.max(0, value), 1 / 2.4) - .055;
    return Math.round(clamp(c * 255, 0, 255));
  };
  return [encode(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s), encode(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s), encode(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)];
}
export function interpolateBackgroundPalette(from: BackgroundPalette, to: BackgroundPalette, progress: number): BackgroundPalette {
  const amount = clamp(progress, 0, 1);
  if (amount === 0) return from;
  if (amount === 1) return to;
  return Object.fromEntries(paletteColors.map(name => {
    const start = rgbToOklab(from[name]), end = rgbToOklab(to[name]);
    return [name, oklabToRgb([start[0] + (end[0] - start[0]) * amount, start[1] + (end[1] - start[1]) * amount, start[2] + (end[2] - start[2]) * amount])];
  })) as BackgroundPalette;
}

/**
 * Derive a small, deterministic set of related background colors from the
 * user's actual accent. Hues stay close to the source while saturation and
 * lightness are bounded for atmosphere layers, including black/white inputs.
 */
export function dynamicBackgroundPalette(accent: string, theme: 'light' | 'dark'): BackgroundPalette {
  const normalized = accent.trim().toLowerCase();
  const key = `${normalized}:${theme}`;
  const cached = backgroundPaletteCache.get(key);
  if (cached) return cached;

  const source = toHsl(normalized);
  const neutral = source.s < .08;
  const hue = neutral ? 218 : source.h;
  const saturation = neutral ? .12 : clamp(source.s * .68, .16, .58);
  const dark = theme === 'dark';
  const sourceLightness = neutral && source.l < .03 ? .08 : neutral && source.l > .97 ? .94 : source.l;
  const lightness = dark
    ? clamp(22 + sourceLightness * 25, 22, 48)
    : clamp(47 + sourceLightness * 25, 47, 72);
  const shade = (hueShift: number, satScale: number, lightShift: number): number[] => fromHsl({
    h: (hue + hueShift + 360) % 360,
    s: clamp(saturation * satScale, neutral ? .08 : .12, .62),
    l: clamp(lightness + lightShift, dark ? 18 : 42, dark ? 54 : 78) / 100,
  });
  const palette = {
    base: shade(0, 1, 0),
    cool: shade(-16, .88, dark ? -5 : -4),
    warm: shade(18, .82, dark ? 5 : 4),
    glow: shade(34, .68, dark ? 10 : 8),
    muted: shade(-30, .55, dark ? -9 : -7),
  };
  backgroundPaletteCache.set(key, palette);
  if (backgroundPaletteCache.size > 48) backgroundPaletteCache.delete(backgroundPaletteCache.keys().next().value!);
  return palette;
}

export function drawBackground(context: CanvasRenderingContext2D, width: number, height: number, time: number, options: BackgroundOptions, particles: BackgroundParticle[], compact = width < 760, paletteOverride?: BackgroundPalette, lightThemeMix = options.theme === 'light' ? 1 : 0) {
  context.clearRect(0, 0, width, height);
  if (options.preset === 'none') return;
  const palette = paletteOverride ?? dynamicBackgroundPalette(options.accent, options.theme);
  const rgb = palette.base, alternate = palette.cool, prism = palette.glow;
  const strength = 1 - .38 * clamp(lightThemeMix, 0, 1);

  if (options.preset === 'flow') {
    const bands = compact ? 2 : 3;
    const rim = context.createLinearGradient(0, 0, width, 0);
    // Thin strokes look disproportionately dark on a pale backdrop.
    const light = clamp(lightThemeMix, 0, 1);
    const edgeOpacity = (.46 - .34 * light) * strength;
    rim.addColorStop(0, color(rgb, 0));
    rim.addColorStop(.18, color(rgb, .61 * edgeOpacity));
    rim.addColorStop(.58, color(prism, edgeOpacity));
    rim.addColorStop(1, color(alternate, 0));
    for (let index = 0; index < bands; index++) {
      const phase = time * .24 + index * .85;
      const y = height * (.2 + index * .13) + Math.sin(phase) * height * .13;
      const wave = Math.sin(phase + 1.7) * height * .2;
      const gradient = context.createLinearGradient(0, y, width, height - y);
      gradient.addColorStop(0, color(rgb, 0));
      gradient.addColorStop(.27, color(index % 2 ? alternate : rgb, (.16 - .04 * light) * strength));
      gradient.addColorStop(.64, color(prism, .115 * strength));
      gradient.addColorStop(1, color(alternate, 0));
      context.beginPath(); context.moveTo(-width * .15, y);
      context.bezierCurveTo(width * .25, y - wave, width * .52, y + wave, width * 1.15, height * .85 - y * .2);
      context.lineTo(width * 1.15, height * .85 - y * .2 + height * .09);
      context.bezierCurveTo(width * .52, y + wave + height * .08, width * .25, y - wave + height * .06, -width * .15, y + height * .06);
      context.closePath(); context.fillStyle = gradient; context.fill();
      context.beginPath(); context.moveTo(-width * .15, y);
      context.bezierCurveTo(width * .25, y - wave, width * .52, y + wave, width * 1.15, height * .85 - y * .2);
      context.strokeStyle = rim; context.lineWidth = 1; context.stroke();
    }
  }

  if (options.preset === 'aurora') {
    context.save(); context.translate(width * .5, height * .5); context.rotate(-.35); context.translate(-width * .5, -height * .5);
    for (let index = 0; index < (compact ? 2 : 5); index++) {
      const phase = time * .27 + index * .9, x = width * (.06 + index * .2) + Math.sin(phase) * width * .09;
      const wave = Math.cos(phase + 1) * width * .19, thickness = width * .12;
      const gradient = context.createLinearGradient(x - thickness, 0, x + thickness, 0);
      gradient.addColorStop(0, color(rgb, 0)); gradient.addColorStop(.37, color(index % 2 ? alternate : rgb, .07 * strength)); gradient.addColorStop(.59, color(prism, .13 * strength)); gradient.addColorStop(1, color(alternate, 0));
      context.beginPath(); context.moveTo(x, -height * .3);
      context.bezierCurveTo(x + wave, height * .2, x - wave, height * .65, x + wave * .4, height * 1.3);
      context.lineTo(x + wave * .4 + thickness, height * 1.3);
      context.bezierCurveTo(x - wave + thickness, height * .65, x + wave + thickness, height * .2, x + thickness, -height * .3);
      context.closePath(); context.fillStyle = gradient; context.fill();
    }
    context.restore();
  }

  if (options.preset === 'orbits') {
    context.save(); context.translate(width * .42, height * .56); context.rotate(-.45 + Math.sin(time * .1) * .1);
    for (let index = 0; index < (compact ? 2 : 4); index++) {
      const radius = Math.min(width, height) * (.23 + index * .13), angle = time * (.1 + index * .025) + index * 1.5;
      context.beginPath(); context.ellipse(0, 0, radius * 1.55, radius * .7, 0, 0, Math.PI * 2);
      const ring = context.createLinearGradient(-radius, 0, radius, 0);
      ring.addColorStop(0, color(rgb, .04 * strength)); ring.addColorStop(.64, color(prism, .26 * strength)); ring.addColorStop(1, color(alternate, .06 * strength));
      context.strokeStyle = ring; context.lineWidth = 1; context.stroke();
      const x = Math.cos(angle) * radius * 1.55, y = Math.sin(angle) * radius * .7;
      context.beginPath(); context.arc(x, y, 4, 0, Math.PI * 2); context.fillStyle = color(rgb, .8 * strength); context.fill();
      context.beginPath(); context.arc(x, y, 9, 0, Math.PI * 2); context.fillStyle = color(rgb, .1 * strength); context.fill();
    }
    context.restore();
  }

  const points = particles.map(particle => ({ ...particlePosition(particle, time, width, height), particle }));
  if (options.preset === 'constellation') {
    const reach = Math.min(180, width * .24);
    for (let first = 0; first < points.length; first++) {
      let links = 0;
      for (let second = first + 1; second < points.length && links < 3; second++) {
        const a = points[first], b = points[second], distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance >= reach) continue;
        context.beginPath(); context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
        context.strokeStyle = color(rgb, (1 - distance / reach) * .32 * strength); context.lineWidth = .8; context.stroke(); links++;
      }
    }
  }
  points.forEach(({ x, y, particle }, index) => {
    const edge = Math.min(1, x / 40, (width - x) / 40, y / 40, (height - y) / 40);
    const alpha = (.42 + Math.sin(time * .7 + particle.phase) * .16) * strength * Math.max(0, edge);
    const particleColor = index % 5 === 0 ? palette.warm : index % 3 === 0 ? palette.muted : index % 3 === 1 ? rgb : alternate;
    context.fillStyle = color(particleColor, alpha);
    context.beginPath(); context.arc(x, y, particle.radius, 0, Math.PI * 2); context.fill();
    if (index % 5 === 0) {
      context.beginPath(); context.arc(x, y, particle.radius * 3.5, 0, Math.PI * 2); context.fillStyle = color(rgb, alpha * .1); context.fill();
      if (options.preset === 'flow') {
        context.beginPath(); context.moveTo(x - 18, y + 7); context.lineTo(x, y); context.strokeStyle = color(rgb, alpha * .28); context.lineWidth = .8; context.stroke();
      }
    }
  });
}

export interface PaletteCircle {x:number;y:number;radius:number;start:number;duration:number}
export function paletteRadius(circle:PaletteCircle,now=performance.now()){
  const progress=Math.min(1,Math.max(0,(now-circle.start)/circle.duration));
  return circle.radius*(1-Math.pow(1-progress,3));
}
interface RunningBackground {
  options:BackgroundOptions;repaint?:()=>void;canAnimate?:()=>boolean;waves?:PaletteWaves;
  outgoing?:{context:CanvasRenderingContext2D;options:BackgroundOptions};
}
const running=new WeakMap<HTMLCanvasElement,RunningBackground>();
// The old colours sit inside the same animated clip as the old CSS gradient.
// Share the wallpaper clock and particles so neither side jumps or freezes.
export function prepareOutgoingBackground(canvas: HTMLCanvasElement, layer: HTMLElement) {
  const renderer = running.get(canvas);
  if (!renderer || renderer.options.preset === 'none') return;
  const surface = document.createElement('canvas');
  const context = surface.getContext('2d');
  if (!context) return;
  layer.append(surface);
  return {
    capture() { renderer.outgoing = {context, options:{...renderer.options}}; },
    paint() { renderer.repaint?.(); },
    release() { if (renderer.outgoing?.context === context) renderer.outgoing = undefined; }
  };
}
export function previewBackgroundAccent(canvas:HTMLCanvasElement,accent:string){
  const renderer=running.get(canvas);if(!renderer)return;
  renderer.options.accent=accent;
  if(!renderer.canAnimate?.())renderer.repaint?.();
}
export function beginBackgroundWaves(canvas:HTMLCanvasElement,model:PaletteWaves){
  const renderer=running.get(canvas);if(!renderer)return ()=>{};renderer.waves=model;
  return ()=>{if(renderer.waves===model){renderer.waves=undefined;renderer.repaint?.();}};
}

export function startBackground(canvas: HTMLCanvasElement, options: BackgroundOptions) {
  const context = canvas.getContext('2d');
  if (!context) { canvas.dataset.animation = 'unavailable'; return () => {}; }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 1, height = 1, ratio = 1, frame = 0, last = 0, time = 2.4, disposed = false, compact = true;
  let quality = backgroundQuality(1, 1, 1, options.level), particles = backgroundParticles(quality.particleCount);
  let paintCost = 0;
  const waveBuffers=new Map<string,{paint:HTMLCanvasElement;mask:HTMLCanvasElement}>();
  const spareBuffers:{paint:HTMLCanvasElement;mask:HTMLCanvasElement}[]=[];
  const releaseBuffers=(buffers:{paint:HTMLCanvasElement;mask:HTMLCanvasElement})=>{for(const buffer of [buffers.paint,buffers.mask]){buffer.width=1;buffer.height=1;}};
  const recycleBuffers=(buffers:{paint:HTMLCanvasElement;mask:HTMLCanvasElement})=>{if(spareBuffers.length<2)spareBuffers.push(buffers);else releaseBuffers(buffers);};
  const renderer:RunningBackground={options};running.set(canvas,renderer);
  // Compact devices use the lower frame rate and pixel budget from
  // backgroundQuality, so the wallpaper can move without full-screen redraws.
  const canAnimate = () => document.documentElement?.dataset.welcomeScene !== 'true' && options.preset !== 'none' && options.motion && options.level !== 'minimal' && document.documentElement?.dataset.motion !== 'off' && document.documentElement?.dataset.motionLevel !== 'minimal' && !media.matches && !document.hidden;
  renderer.canAnimate=canAnimate;
  let paletteSignature=`${options.accent}:${options.theme}`;
  let paletteFrom=dynamicBackgroundPalette(options.accent,options.theme),paletteTo=paletteFrom;
  let themeFrom=options.theme==='light'?1:0,themeTo=themeFrom,transitionStart=0,transitionDuration=0;
  const paletteAt=(now:number)=>{
    if(!transitionDuration)return {palette:paletteTo,themeMix:themeTo,progress:1};
    const raw=clamp((now-transitionStart)/transitionDuration,0,1),eased=raw*raw*(3-2*raw);
    if(raw>=1){paletteFrom=paletteTo;themeFrom=themeTo;transitionDuration=0;return {palette:paletteTo,themeMix:themeTo,progress:1};}
    return {palette:interpolateBackgroundPalette(paletteFrom,paletteTo,eased),themeMix:themeFrom+(themeTo-themeFrom)*eased,progress:raw};
  };
  const resolvePalette=(now:number)=>{
    const current=paletteAt(now),nextSignature=`${options.accent}:${options.theme}`;
    if(nextSignature!==paletteSignature){
      const target=dynamicBackgroundPalette(options.accent,options.theme);
      paletteSignature=nextSignature;paletteFrom=current.palette;paletteTo=target;themeFrom=current.themeMix;themeTo=options.theme==='light'?1:0;
      transitionStart=now;transitionDuration=canAnimate()?Math.max(1,options.transitionDuration??520):0;
      if(!transitionDuration){paletteFrom=paletteTo;themeFrom=themeTo;}
      return {palette:paletteFrom,themeMix:themeFrom,progress:transitionDuration?0:1};
    }
    return current;
  };
  const paint = (now = performance.now()) => {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const started = performance.now();
    // A wave already interpolates the palette spatially. Never start another
    // timed colour fade on the first plain frame following the reveal.
    if(renderer.waves || renderer.outgoing || document.documentElement?.dataset.homeReveal === 'true' ||
        document.documentElement?.dataset.mobileReveal !== undefined){
      const signature=`${options.accent}:${options.theme}`;
      if(paletteSignature!==signature||transitionDuration){
        paletteSignature=signature;
        paletteFrom=paletteTo=dynamicBackgroundPalette(options.accent,options.theme);
        themeFrom=themeTo=options.theme==='light'?1:0;
        transitionDuration=0;
      }
    }
    const appearance=resolvePalette(now);
    // Small stacks can clip directly without full-frame offscreen buffers. drawBackground
    // clears inside the clip, so the previous palette cannot bleed through.
    if(renderer.waves?.waves.length && renderer.waves.waves.length<=3){
      const {base,waves}=renderer.waves;
      drawBackground(context,width,height,time,base.options,particles,compact);
      let previous=base.options;
      for(const wave of waves){
        context.save();
        context.beginPath();
        context.arc(wave.x,wave.y,paletteRadius(wave,now),0,Math.PI*2);
        context.clip();
        // Ease the light in the revealed region while the circular front expands.
        // Text and controls still switch together in their own palette layer.
        const target=wave.paint.options;
        const amount=clamp((now-wave.start)/(wave.duration*.36),0,1);
        const mix=amount*amount*(3-2*amount);
        const tint=amount<1 ? interpolateBackgroundPalette(
          dynamicBackgroundPalette(previous.accent,previous.theme),
          dynamicBackgroundPalette(target.accent,target.theme),mix
        ) : undefined;
        const light=Number(previous.theme==='light')*(1-mix)+Number(target.theme==='light')*mix;
        drawBackground(context,width,height,time,target,particles,compact,tint,light);
        previous=target;
        context.restore();
      }
      paintCost=paintCost*.85+(performance.now()-started)*.15;
      return;
    }
    if(renderer.waves?.waves.length){
      const model=renderer.waves,paints=activePaints(model),keys=new Set(paints.map(paint=>paint.key));
      for(const [key,buffers]of waveBuffers)if(!keys.has(key)){recycleBuffers(buffers);waveBuffers.delete(key);}
      const radii=model.waves.map(wave=>paletteRadius(wave,now));
      context.clearRect(0,0,width,height);context.globalCompositeOperation='lighter';
      for(const palette of paints){
        let buffers=waveBuffers.get(palette.key);if(!buffers){buffers=spareBuffers.pop()??{paint:document.createElement('canvas'),mask:document.createElement('canvas')};waveBuffers.set(palette.key,buffers);}
        for(const buffer of [buffers.paint,buffers.mask])if(buffer.width!==canvas.width||buffer.height!==canvas.height){buffer.width=canvas.width;buffer.height=canvas.height;}
        const ink=buffers.paint.getContext('2d')!,mask=buffers.mask.getContext('2d')!;
        ink.setTransform(ratio,0,0,ratio,0,0);ink.globalCompositeOperation='source-over';drawBackground(ink,width,height,time,palette.options,particles,compact);
        mask.setTransform(ratio,0,0,ratio,0,0);mask.globalCompositeOperation='source-over';mask.clearRect(0,0,width,height);mask.fillStyle='white';
        if(model.base.key===palette.key)mask.fillRect(0,0,width,height);
        for(const [i,wave] of model.waves.entries()){mask.globalCompositeOperation=wave.paint.key===palette.key?'source-over':'destination-out';mask.beginPath();mask.arc(wave.x,wave.y,radii[i],0,Math.PI*2);mask.fill();}
        ink.globalCompositeOperation='destination-in';ink.drawImage(buffers.mask,0,0,width,height);ink.globalCompositeOperation='source-over';context.drawImage(buffers.paint,0,0,width,height);
      }
      context.globalCompositeOperation='source-over';paintCost=paintCost*.85+(performance.now()-started)*.15;return;
    }
    for(const buffers of waveBuffers.values())recycleBuffers(buffers);waveBuffers.clear();
    drawBackground(context,width,height,time,options,particles,compact,appearance.palette,appearance.themeMix);
    if (renderer.outgoing) {
      const {context:old, options:previous} = renderer.outgoing;
      if (old.canvas.width !== canvas.width) old.canvas.width = canvas.width;
      if (old.canvas.height !== canvas.height) old.canvas.height = canvas.height;
      old.setTransform(ratio,0,0,ratio,0,0);
      drawBackground(old,width,height,time,previous,particles,compact);
    }
    paintCost = paintCost * .85 + (performance.now() - started) * .15;
  };
  renderer.repaint=()=>{if(!disposed)paint();};
  const clearSchedule = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  const tick = (now: number) => {
    frame = 0;
    if (disposed || !canAnimate()) return;
    const modelBusy = document.documentElement?.hasAttribute?.("data-device-generating");
    // Spend the compositing budget on the circular edge during a mobile reveal.
    // The background still advances, at a lower sampling rate.
    const reveal = document.documentElement?.dataset.mobileReveal;
    // Android is compositing a cached frame over the new theme. The mutation
    // observer paints the incoming palette once. Avoid dirtying the full
    // canvas and every refracting surface again while the native clip runs.
    if (reveal === 'capture' || reveal === 'playing') {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const interval = 1000 / (reveal !== undefined ? 15 : modelBusy || paintCost > 5.5 ? 30 : quality.fps);
    if (!last || now - last + .48 >= interval) {
      if (last) time += Math.min(.1, (now - last) / 1000);
      last = now; paint(now);
    }
    // RAF itself is the clock. A timeout followed by RAF added an extra
    // display interval on Android and made the nominal 20fps loop stutter.
    frame = requestAnimationFrame(tick);
  };
  const synchronize = () => {
    if (disposed) return;
    if(!canAnimate()){clearSchedule();last=0;}
    canvas.dataset.animation = canAnimate() ? 'running' : 'still';
    // Attribute notifications from repeated presses must not draw extra full frames.
    if (!document.hidden && !(frame && (renderer.waves || document.documentElement?.dataset.homeReveal))) paint();
    if (canAnimate()&&!frame) frame = requestAnimationFrame(tick);
  };
  const resize = () => {
    if (disposed) return;
    const box = canvas.getBoundingClientRect(); width = Math.max(1, box.width); height = Math.max(1, box.height);
    compact = width < 760 || window.matchMedia('(pointer: coarse)').matches;
    quality = backgroundQuality(width, height, window.devicePixelRatio, options.level, compact); ratio = quality.pixelRatio;
    particles = backgroundParticles(quality.particleCount);
    canvas.width = Math.max(1, Math.floor(width * ratio)); canvas.height = Math.max(1, Math.floor(height * ratio));
    synchronize();
  };
  const observer = new ResizeObserver(resize); observer.observe(canvas);
  const appearanceObserver = document.documentElement ? new MutationObserver(synchronize) : undefined;
  appearanceObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-platform','data-accent','data-custom-accent','data-theme','data-background','data-welcome-scene'] });
  media.addEventListener('change', synchronize); document.addEventListener('visibilitychange', synchronize);
  resize();
  return () => {
    disposed = true; running.delete(canvas); clearSchedule();
    for(const buffers of [...waveBuffers.values(),...spareBuffers])releaseBuffers(buffers);waveBuffers.clear();spareBuffers.length=0;
    observer.disconnect(); appearanceObserver?.disconnect(); media.removeEventListener('change', synchronize); document.removeEventListener('visibilitychange', synchronize);
    canvas.dataset.animation = 'stopped';
  };
}
