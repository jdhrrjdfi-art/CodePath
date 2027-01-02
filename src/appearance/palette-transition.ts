import {appearanceTokens, resolvedTheme, type AccentColor} from './settings';
import {flushSync} from 'react-dom';
import {motionSpeedMultiplier} from './motion-presets';
import {beginBackgroundWaves,paletteRadius,prepareOutgoingBackground} from './background-renderer';
import {activePaints,settleCoveredWaves,type PalettePaint,type PaletteWave,type PaletteWaves} from './palette-waves';

let origin:{x:number;y:number;at:number;toolbar:boolean}|undefined;
let sheet:CSSStyleSheet|undefined;
let signature: string[] = [];
const cssSources=new Map<string,string>();

interface Surface {host:HTMLDivElement;body:HTMLDivElement;key:string;remove:()=>void}
interface PaletteMask {svg:SVGSVGElement;mask:SVGMaskElement;group:SVGGElement;base:SVGRectElement;circles:Map<PaletteWave,SVGCircleElement>}
interface Layers {liveWelcome:boolean;width:number;height:number;masks:Map<string,PaletteMask>;model:PaletteWaves;surfaces:Map<string,Surface[]>;template:HTMLElement;sheet:CSSStyleSheet;content:HTMLElement;opacity:string;backdrop:HTMLElement;uiGroup:HTMLDivElement;backgroundGroup:HTMLDivElement;scrollX:number;scrollY:number;pendingScroll:boolean;frame:number;finishBackground:()=>void;observer:MutationObserver}
let layers:Layers|undefined;
let themeReveal: ReturnType<typeof beginThemeReveal> | undefined;

function paletteHost(className: string, styles: CSSStyleSheet) {
  const root=document.documentElement,host=document.createElement('div');host.className=className;host.setAttribute('aria-hidden','true');host.inert=true;
  for(const attribute of root.attributes)if(!['class','id','data-palette-transition'].includes(attribute.name))host.setAttribute(attribute.name,attribute.value);
  // The transition surface is rendered in a shadow root, so it cannot inherit
  // the inline design tokens from <html>. Copy them before cloning the UI;
  // otherwise the live page can briefly show fallback gray surfaces and text.
  for(let index=0;index<root.style.length;index++){
    const property=root.style.item(index);
    if(property.startsWith('--'))host.style.setProperty(property,root.style.getPropertyValue(property));
  }
  const shadow=host.attachShadow({mode:'closed'});shadow.adoptedStyleSheets=[styles];
  const body=document.createElement('div');body.className='palette-body';
  return {host, body, shadow};
}

// Shadow styles suppress automatic entrances. Follow the original clocks
// instead, so a running spinner or transform never restarts on the old side.
function mirrorMotion(source: HTMLElement, copy: HTMLElement) {
  function counterpart(node: Node): Node | undefined {
    if (node === source) return copy;
    const parent = node.parentNode;
    if (!parent) return;
    const mirror = counterpart(parent);
    return mirror?.childNodes[Array.prototype.indexOf.call(parent.childNodes,node)];
  }
  const following = new Map<Animation,Animation>();
  function follow(animation: Animation) {
    const effect = animation.effect;
    if (following.has(animation) || !(effect instanceof KeyframeEffect) || !effect.target) return;
    const target = counterpart(effect.target);
    if (!(target instanceof Element)) return;
    const frames = effect.getKeyframes();
    if (!frames.length || frames.some(frame => 'clipPath' in frame || 'color' in frame || 'backgroundColor' in frame)) return;
    const twin = target.animate(frames, {...effect.getTiming(),pseudoElement:effect.pseudoElement});
    twin.playbackRate = animation.playbackRate;
    if (animation.startTime !== null) twin.startTime = animation.startTime;
    else twin.currentTime = animation.currentTime;
    if (animation.playState === 'paused') twin.pause();
    following.set(animation,twin);
    if (animation.id.startsWith('codepath-')) {
      animation.addEventListener('cancel', () => twin.cancel(), {once:true});
    }
  }
  source.getAnimations({subtree:true}).forEach(follow);
  const started = (event: Event) => {
    if (event.target instanceof Element) event.target.getAnimations().forEach(follow);
  };
  const surface = (event: Event) => {
    if (event instanceof CustomEvent && event.detail instanceof Animation) follow(event.detail);
  };
  source.addEventListener('surface-motion',surface);
  source.addEventListener('animationstart',started);
  const changes = new MutationObserver(records => {
    for (const {target,attributeName} of records) {
      const twin = counterpart(target);
      if (attributeName?.startsWith('data-glass-') && twin instanceof Element && target instanceof Element) {
        twin.toggleAttribute(attributeName,target.hasAttribute(attributeName));
        continue;
      }
      if (target instanceof HTMLElement && twin instanceof HTMLElement) twin.style.cssText = target.style.cssText;
      if (target instanceof Text && twin instanceof Text) twin.data = target.data;
    }
  });
  changes.observe(source,{subtree:true,attributes:true,attributeFilter:['style','data-glass-held','data-glass-pull'],characterData:true});
  return () => {
    source.removeEventListener('surface-motion',surface);
    source.removeEventListener('animationstart',started);
    changes.disconnect();
    following.forEach(animation => animation.cancel());
  };
}

function surfaceBox(source:HTMLElement) {
  const box=document.createElement(source.localName);
  for (const {name,value} of source.attributes) box.setAttribute(name,value);
  return box;
}

// Keep child indices stable for mirrored animations, but leave distant
// settings sections empty until scrolling actually brings them into view.
function mobileSurface(content:HTMLElement, deferred:Set<HTMLElement>) {
  const branch=new Set<HTMLElement>([content]);
  for (const panel of deferred) {
    for (let parent=panel.parentElement;parent && !branch.has(parent);parent=parent.parentElement) branch.add(parent);
  }
  function copy(node:Node):Node {
    if (!(node instanceof HTMLElement)) return node.cloneNode(true);
    if (deferred.has(node)) return surfaceBox(node);
    if (node.matches('iframe,video,audio,object,embed,script')) return document.createTextNode('');
    if (!branch.has(node)) return node.cloneNode(true);
    const box=surfaceBox(node);
    for (const child of node.childNodes) box.append(copy(child));
    return box;
  }
  return copy(content) as HTMLElement;
}

function beginThemeReveal(content: HTMLElement, backdrop: HTMLElement, canvas: HTMLCanvasElement, mobile?:{duration:number;end:()=>void;preview?:'light'|'dark'}) {
  const root = document.documentElement;
  const {x,y} = origin ?? {x: innerWidth - 48, y: 32};
  const w = innerWidth, h = innerHeight;
  const radius = Math.ceil(Math.hypot(Math.max(x, w-x), Math.max(y, h-y))) + 4;
  const duration = mobile?.duration ?? Math.round(570 * motionSpeedMultiplier(root.dataset.motionSpeed));
  const {host,body,shadow} = paletteHost('home-palette',surfaceSheet());
  // Draw the requested palette inside a simple expanding disc. The live
  // document stays in its original theme until the disc covers it completely.
  const preview = mobile?.preview;
  if (mobile) host.classList.add('mobile-palette');
  if (preview) {
    host.dataset.theme = preview;
    const tokens = appearanceTokens(preview, (root.dataset.accent || 'sage') as AccentColor, false, root.dataset.customAccent || undefined);
    for (const [key,value] of Object.entries(tokens)) host.style.setProperty(key,value);
    host.style.colorScheme = preview;
  }
  const panels = Array.from(content.querySelectorAll<HTMLElement>('.settings-page > .settings-section'));
  const bounds = panels.map(panel => panel.getBoundingClientRect());
  const deferred=new Set(mobile ? panels.filter((_,i)=>bounds[i].bottom < -140 || bounds[i].top > h+140) : []);
  const shell = mobile ? mobileSurface(content,deferred) : content.cloneNode(true) as HTMLElement;
  const container = document.createElement('div');
  container.id = 'root';
  container.append(shell);
  body.append(container);
  shadow.append(body);
  // The only canvases inside the settings UI are static preset thumbnails.
  // Copy just those previews, never the live full-screen canvas.
  function thumbnails(source:HTMLElement,target:HTMLElement) {
    const originals=Array.from(source.querySelectorAll<HTMLCanvasElement>('canvas.background-thumbnail'))
      .filter(canvas=>!deferred.has(canvas.closest<HTMLElement>('.settings-section')!));
    target.querySelectorAll<HTMLCanvasElement>('canvas.background-thumbnail').forEach((canvas,i)=>{
      if (originals[i]) canvas.getContext('2d')?.drawImage(originals[i],0,0);
    });
  }
  thumbnails(content,shell);
  // A clip creates a Backdrop Root. Keep the wallpaper and its glass in
  // the same scene, and clip only the outgoing scene as a whole.
  const paper = surfaceBox(backdrop);
  const filters = document.getElementById('cp-glass-rim')?.closest('svg');
  if (filters) container.prepend(filters.cloneNode(true));
  container.prepend(paper);
  const wallpaper = prepareOutgoingBackground(canvas,paper);
  const snow = backdrop.querySelector<HTMLElement>('.winter-snow');
  const flakes = snow?.cloneNode(true) as HTMLElement | undefined;
  if (flakes) paper.append(flakes);
  const releaseSnow = snow && flakes && mirrorMotion(snow,flakes);
  const left = scrollX;
  const initialOffset = scrollY;
  let offset = initialOffset;
  const offsets = () => {
    host.style.setProperty('--palette-top', -offset + 'px');
    host.style.setProperty('--palette-left', -left + 'px');
  };
  offsets();
  const mirror = mirrorMotion(content,shell);
  const main = content.querySelector('main');
  const copiedMain = shell.querySelector('main');
  const drift = content.querySelector<HTMLCanvasElement>('.dock-snow');
  const snowCopy = shell.querySelector<HTMLCanvasElement>('.dock-snow')?.getContext('2d');
  // The drift redraws only on contact or during settling. No canvas readback
  // is needed on idle reveal frames.
  const syncSnow = () => {
    if (!snowCopy || !drift?.width || !drift.height) return;
    snowCopy.clearRect(0,0,drift.width,drift.height);
    snowCopy.drawImage(drift,0,0);
  };
  const syncMain = () => {
    if (main && copiedMain) copiedMain.scrollTop = main.scrollTop;
    cull();
  };
  const twins = shell.querySelectorAll<HTMLElement>('.settings-page > .settings-section');
  const initialScroll=main?.scrollTop ?? 0;
  const cull = () => {
    const delta = offset - initialOffset + (main?.scrollTop ?? 0)-initialScroll;
    bounds.forEach(({top,bottom,height},i) => {
      const away = bottom < delta - 140 || top > delta + h + 140;
      if (twins[i].hasAttribute('data-reveal-offscreen') === away) return;
      if (!away && deferred.delete(panels[i])) {
        for (const child of panels[i].childNodes) twins[i].append(child.cloneNode(true));
        thumbnails(panels[i],twins[i]);
      }
      twins[i].toggleAttribute('data-reveal-offscreen',away);
      twins[i].style.setProperty('--reveal-panel-size',height + 'px');
    });
  };
  cull();
  const backgrounds = new Map<string,string>();
  let starts: number[] = [];
  let animation: Animation | undefined;
  let watch = 0;
  // Leave interpolation to the browser. After a blocked frame, repay the
  // missing time instead of jumping across a large part of the viewport.
  function watchProgress(wipe: Animation) {
    cancelAnimationFrame(watch);
    let previous = 0;
    // WebView may report a delayed compositor start and then finish before
    // the next paint. Advance the mobile mask only on presented frames.
    if (mobile) {
      wipe.pause();
      wipe.currentTime = 0;
    }
    const sample = (now: number) => {
      if (animation !== wipe) return;
      if (mobile) {
        const step = previous ? Math.min(65, Math.max(0, now - previous)) : 16;
        previous = now;
        const position = Number(wipe.currentTime) + step * wipe.playbackRate;
        wipe.currentTime = Math.max(0, Math.min(duration, position));
        if (position <= 0 || position >= duration) return stop();
      } else {
        if (wipe.playState !== 'running') return;
        const gap = Number(wipe.currentTime) - previous;
        if (Math.abs(gap) > 50 && typeof wipe.startTime === 'number') {
          wipe.startTime += (Math.abs(gap) - 32)/Math.abs(wipe.playbackRate);
        }
        previous = Number(wipe.currentTime);
      }
      watch = requestAnimationFrame(sample);
    };
    watch = requestAnimationFrame(sample);
  }
  const stop = () => {
    if (!mobile && themeReveal?.stop !== stop) return;
    if (!mobile) themeReveal = undefined;
    main?.removeEventListener('scroll',syncMain);
    window.removeEventListener('scroll',scroll);
    window.removeEventListener('hashchange',stop);
    window.removeEventListener('resize',stop);
    cancelAnimationFrame(watch);
    // Commit while the disc still covers the old scene and colour transitions are suppressed.
    mobile?.end();
    animation?.cancel();
    mirror();
    wallpaper?.release();
    if (preview) wallpaper?.paint();
    drift?.removeEventListener('snowpaint',syncSnow);
    releaseSnow?.();
    host.remove();
    delete root.dataset.homeReveal;
  };
  function clipAt(time: number) {
    let path = starts.length % 2 ? 'M0 0H' + w + 'V' + h + 'H0Z' : '';
    for (const start of starts) {
      const t = Math.min(1, Math.max(0, (time-start)/duration));
      const r = Math.max(.01, radius*t*t*(3-2*t));
      path += 'M' + (x-r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + (2*r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2*r) + ' 0Z';
    }
    return 'path(evenodd, "' + path + '")';
  }
  function advance(change: () => void) {
    const theme = root.dataset.theme!;
    const previous = preview ? '' : backgrounds.get(theme) ?? getComputedStyle(backdrop).background;
    backgrounds.set(theme,previous);
    const tokens = root.style.cssText;
    const toggle = !preview && content.querySelector('[data-palette-control]')?.cloneNode(true);
    // Two presses can arrive in one frame. Identical circles would cancel
    // in an even-odd path, so keep at least one sample between fronts.
    const elapsed = Math.max(duration/32, Number(animation?.currentTime ?? 0));
    animation?.cancel();

    if (!preview && !root.dataset.homeReveal) root.dataset.homeReveal = 'true';
    wallpaper?.capture(preview ? {theme:preview,accent:host.style.getPropertyValue('--accent')} : undefined);
    if (!preview) {
      change();
      if (root.dataset.theme === theme) return stop();
    }
    wallpaper?.paint();
    paper.style.background = previous;
    if (!preview && host.dataset.theme !== theme) {
      host.dataset.theme = theme;
      host.style.cssText = tokens;
      offsets();
      if (toggle) shell.querySelector('[data-palette-control]')?.replaceWith(toggle);
    }
    if (mobile) root.dataset.mobileReveal='';
    if (!host.isConnected) document.body.append(host);
    if (mobile) {
      // Reading main.scrollTop after mounting the shadow would synchronously
      // lay out both pages before the first frame. Use the pre-mount sample.
      if (copiedMain && initialScroll) copiedMain.scrollTop=initialScroll;
      syncSnow();
      drift?.addEventListener('snowpaint',syncSnow);
      main?.addEventListener('scroll',syncMain,{passive:true});
      window.addEventListener('scroll',scroll,{passive:true});
      window.addEventListener('hashchange',stop);
      window.addEventListener('resize',stop);
    }
    // Preserve the rendered phase of each unfinished front.
    starts = starts.map(s => s-elapsed).filter(s => s > -duration);
    starts.push(0);
    // A single circle has an exact cubic interpolation. Only overlapping
    // circles need individual timelines as the older ones reach the edge.
    const single = starts.length === 1;
    const frames = preview ? [0,radius].map(r=>({clipPath:'circle('+r+'px at '+x+'px '+y+'px)'})) : single ? [{clipPath:clipAt(0)}, {clipPath:clipAt(duration)}]
      : Array.from({length: 33}, (_, i) => ({clipPath: clipAt(duration*i/32)}));
    const wipe = host.animate(frames, {id:mobile?'mobile-palette-reveal':'desktop-palette-reveal',duration,fill:'both',
      easing:preview ? 'cubic-bezier(.2,.48,.38,1)' : single ? 'cubic-bezier(.333333,0,.666667,1)' : 'linear'});
    animation = wipe;
    watchProgress(wipe);
    wipe.onfinish = () => { if (animation === wipe) stop(); };
  }
  const scroll = () => {
    offset = scrollY;
    offsets();
    cull();
  };
  function direction(forward:boolean) {
    if(!animation)return;
    if(!forward && Number(animation.currentTime)<1) animation.currentTime=1;
    animation.playbackRate=forward?1:-1;
    if(!mobile && animation.playState==='finished')animation.play();
  }
  return {stop,advance,scroll,direction};
}
export function rememberPaletteOrigin(element:Element,event:Pick<MouseEvent,'detail'|'clientX'|'clientY'>){
  const toolbar = element.matches('.topbar [data-palette-control]');
  const box = toolbar || !event.detail ? element.getBoundingClientRect() : undefined;
  origin = {toolbar, at:performance.now(),
    x:box ? box.x + box.width/2 : event.clientX, y:box ? box.y + box.height/2 : event.clientY};
}
function surfaceSheet(){
  // Compare individual sources without concatenating the entire stylesheet
  // bundle on the first frame of each transition.
  const sources = Array.from(document.styleSheets, s => s.href ?? s.ownerNode?.textContent ?? '');
  sources.push(String(cssSources.size));
  if (sheet && sources.length === signature.length && sources.every((v,i) => signature[i] === v)) return sheet;
  signature = sources;
  const read=(s:CSSStyleSheet):string=>{try{return Array.from(s.cssRules,r=>r instanceof CSSImportRule&&r.styleSheet?read(r.styleSheet):r.cssText).join('\n');}catch{return '';}};
  const css=Array.from(document.styleSheets,s=>s.href?(cssSources.get(s.href)??read(s)):(s.ownerNode?.textContent??read(s))).join('\n')
    .replace(/(?:\bhtml|:root)((?:\[[^\]]+\])*)(?![\w-])/g,(_,attributes:string)=>attributes?`:host(${attributes})`:':host')
    .replace(/(?<![\w-])body(?![\w-])/g,'.palette-body');
  sheet=new CSSStyleSheet();sheet.replaceSync(css+`\n
    :host{transition:none!important;position:fixed!important;inset:0!important;display:block!important;z-index:2147483000!important;pointer-events:none!important;overflow:hidden!important;background:transparent!important;contain:strict!important;}
    :host(.home-palette) .app-backdrop {position:fixed!important;inset:0!important;z-index:-1!important;}
    :host(.home-palette) .app-backdrop > canvas {display:block;width:100%;height:100%;}
    :host(.palette-background){position:absolute!important;z-index:0!important;}
    .palette-body{position:absolute!important;inset:0!important;margin:0!important;overflow:hidden!important;background:transparent!important;}
    .palette-body>#root{position:relative;top:var(--palette-top,0px);left:var(--palette-left,0px)}
    .palette-body>.app-backdrop{position:absolute!important;inset:0!important;z-index:0!important;}
    .palette-body :is(.app-shell,.setup-screen){opacity:1!important;}
    *,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important;}
    /* Android WebView reuses rectangular backdrop tiles across a circular
       clip. Only the temporary replica must avoid sampling the live layer. */
    :host(.mobile-palette) *, :host(.mobile-palette) *::before, :host(.mobile-palette) *::after,
    :host(:not(.home-palette)) *, :host(:not(.home-palette)) *::before, :host(:not(.home-palette)) *::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}
  `);return sheet;
}
// Use a single reversible front on small screens.
function compactPalette() {
  return document.documentElement.dataset.platform === 'android-preview' ||
    matchMedia('(pointer: coarse), (max-width: 760px)').matches;
}
const warm=()=>{surfaceSheet();for(const s of document.styleSheets)if(s.href&&!cssSources.has(s.href)&&new URL(s.href).origin===location.origin){const href=s.href;void fetch(href).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('text/css'))throw new Error('Stylesheet not available');return r.text();}).then(css=>{cssSources.set(href,css.replace(/url\((['\"]?)([^)'\"]+)\1\)/g,(all,q:string,url:string)=>url.startsWith('data:')?all:`url(${q}${new URL(url,href).href}${q})`));surfaceSheet();}).catch(()=>{});}};
if('requestIdleCallback' in window)window.requestIdleCallback(warm,{timeout:1000});
window.addEventListener('load',warm,{once:true});

// One pruned template is reused by palette, not cloned once per press.
function visibleCopy(source:HTMLElement):HTMLElement{
  if(source.matches('script,iframe,video,audio,object,embed,.app-backdrop,.winter-snow,.feedback-launcher,.feedback-dialog')){const spacer=document.createElement('span');spacer.hidden=true;return spacer;}
  const copy=source.cloneNode(false) as HTMLElement;
  const box=source.getBoundingClientRect();
  if(box.width&&box.height&&(box.bottom< -300||box.top>innerHeight+300)){
    copy.style.setProperty('height',box.height+'px','important');copy.style.setProperty('min-height',box.height+'px','important');copy.style.setProperty('box-sizing','border-box','important');copy.style.setProperty('visibility','hidden','important');return copy;
  }
  for(const child of source.childNodes)copy.append(child instanceof HTMLElement?visibleCopy(child):child.cloneNode(true));
  if(source instanceof HTMLCanvasElement&&copy instanceof HTMLCanvasElement&&source.width&&source.height){copy.width=source.width;copy.height=source.height;copy.getContext('2d')?.drawImage(source,0,0);}
  return copy;
}
function cloneTemplate(template:HTMLElement){
  const copy=template.cloneNode(true) as HTMLElement;
  const originals=template.querySelectorAll('canvas');copy.querySelectorAll('canvas').forEach((canvas,index)=>{const source=originals[index];if(source?.width&&source.height&&!source.hasAttribute('data-palette-frame'))canvas.getContext('2d')?.drawImage(source,0,0);});return copy;
}
function paint():PalettePaint{
  const root=document.documentElement,canvas=document.querySelector<HTMLElement>('.app-backdrop')!,style=getComputedStyle(root);
  const accent=root.style.getPropertyValue('--accent-original').trim()||style.getPropertyValue('--accent-original').trim()||root.style.getPropertyValue('--accent').trim()||style.getPropertyValue('--accent').trim();
  return {key:root.dataset.theme+':'+root.dataset.accent+':'+accent,options:{theme:root.dataset.theme==='light'?'light':'dark',accent,preset:canvas.dataset.background as PalettePaint['options']['preset'],motion:true,level:root.dataset.motionLevel??'rich'}};
}
const svgNamespace='http://www.w3.org/2000/svg';let maskId=0;
function paletteMask(current:Layers,key:string){
  const existing=current.masks.get(key);if(existing)return existing;
  const id='codepath-palette-'+(++maskId),svg=document.createElementNS(svgNamespace,'svg');svg.classList.add('palette-mask-defs');svg.dataset.palette=key;svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  // White and black already encode the reveal. A luminance mask avoids a
  // second viewport-sized filter pass for every palette on every frame.
  const defs=document.createElementNS(svgNamespace,'defs');
  const mask=document.createElementNS(svgNamespace,'mask');mask.id=id;mask.setAttribute('mask-type','luminance');mask.style.maskType='luminance';mask.setAttribute('maskUnits','userSpaceOnUse');mask.setAttribute('maskContentUnits','userSpaceOnUse');mask.setAttribute('x','0');mask.setAttribute('y','0');mask.setAttribute('width',String(current.width));mask.setAttribute('height',String(current.height));
  const group=document.createElementNS(svgNamespace,'g');const base=document.createElementNS(svgNamespace,'rect');base.setAttribute('width',String(current.width));base.setAttribute('height',String(current.height));group.append(base);mask.append(group);defs.append(mask);svg.append(defs);document.body.append(svg);
  const value:PaletteMask={svg,mask,group,base,circles:new Map()};current.masks.set(key,value);return value;
}
function createSurface(current:Layers,key:string,background:boolean):Surface{
  const {host, body, shadow} = paletteHost(background ? 'palette-surface palette-background' : 'palette-surface', current.sheet);
  host.dataset.palette = key;
  if(background){const backdrop=document.createElement('div');backdrop.className='app-backdrop';backdrop.dataset.background=current.backdrop.dataset.background;body.append(backdrop);}
  else {
    // Only a visible picker needs fresh inline swatches and marker coordinates.
    // The rest uses host tokens and syncControls, so avoid measuring every node again.
    const pickerOpen=current.template.querySelector('.custom-theme-palette-disclosure[data-open=true]');
    const copy=key!==current.model.base.key && pickerOpen
      ?visibleCopy(document.getElementById('root')!):cloneTemplate(current.template);
    const custom=document.querySelector('.custom-theme-option');
    if(custom)copy.querySelector('.custom-theme-option')?.replaceWith(custom.cloneNode(true));
    // The theme switch glyph belongs to this paint, not the initial template.
    const toggle=document.querySelector('button[data-palette-control]');
    if(toggle)copy.querySelector('button[data-palette-control]')?.replaceWith(toggle.cloneNode(true));
    if (current.liveWelcome) {
      const container = document.createElement('div');
      container.id = 'root';
      container.append(copy);
      body.append(container);
    } else body.append(copy);
  }
  shadow.append(body);host.style.mixBlendMode=current.liveWelcome?'normal':'plus-lighter';host.style.maskImage='url("#'+paletteMask(current,key).mask.id+'")';host.style.maskMode='match-source';
  (background?current.backgroundGroup:current.uiGroup).append(host);if(!background)current.pendingScroll=true;
  if (current.liveWelcome && !background) {
    // Match the live sheet's exact phase, including fades between directions.
    const source = current.content.querySelector('.welcome-drift canvas');
    const sheet = body.querySelector('.welcome-drift canvas');
    const motion = source?.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'welcome-path');
    if (sheet && motion && motion.effect instanceof KeyframeEffect) {
      const mirror = sheet.animate(motion.effect.getKeyframes(), motion.effect.getTiming());
      mirror.startTime = motion.startTime;
    }
    const mark = current.content.querySelector<HTMLCanvasElement>('canvas[data-palette-frame]');
    const target = body.querySelector<HTMLCanvasElement>('canvas[data-palette-frame]');
    if (mark && target) mark.dispatchEvent(new CustomEvent('palettemirror', {detail:{host, target}}));
  }
  const shell = !background && !current.liveWelcome && body.querySelector<HTMLElement>('.app-shell,.setup-screen');
  const release = shell && mirrorMotion(current.content,shell);
  return {host,body,key,remove:()=>{if(release) release();host.remove();}};
}
function refreshMasks(current:Layers){
  const active=new Set(activePaints(current.model).map(paint=>paint.key)),waves=new Set(current.model.waves);
  for(const [key,surfaces]of current.surfaces)if(!active.has(key)){surfaces.forEach(surface=>surface.remove());current.surfaces.delete(key);current.masks.get(key)?.svg.remove();current.masks.delete(key);}
  for(const [key,definition]of current.masks){
    const fill=current.model.base.key===key?'white':'black';
    if(definition.base.getAttribute('fill')!==fill)definition.base.setAttribute('fill',fill);
    for(const [wave,circle]of definition.circles)if(!waves.has(wave)){circle.remove();definition.circles.delete(wave);}
    for(const wave of current.model.waves)if(!definition.circles.has(wave)){const circle=document.createElementNS(svgNamespace,'circle');circle.setAttribute('cx',String(wave.x));circle.setAttribute('cy',String(wave.y));circle.setAttribute('fill',wave.paint.key===key?'white':'black');definition.group.append(circle);definition.circles.set(wave,circle);}
  }
}
const canClipCircle = typeof CSS !== 'undefined' && CSS.supports('clip-path','path(evenodd, "M0 0H1V1Z")');
function drawMasks(current:Layers,now:number){
  // A single front needs only a disc and its complement. Avoid four full-screen
  // luminance masks until the next overlapping front actually arrives.
  const [first] = current.model.waves;
  if(current.model.waves.length===1 && (current.liveWelcome || current.surfaces.size===2)){
    const r=paletteRadius(first,now), {x,y}=first;
    const hole=canClipCircle?`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`:'';
    for(const [key,surfaces] of current.surfaces){
      current.masks.get(key)?.circles.get(first)?.setAttribute('r',r.toFixed(2));
      const clip=key===first.paint.key ? `circle(${r}px at ${x}px ${y}px)`
        : canClipCircle ? `path(evenodd, "M0 0H${current.width}V${current.height}H0Z${hole}")` : '';
      for(const {host} of surfaces){
        if(clip){host.style.maskImage='none';host.style.clipPath=clip;}
        else {host.style.clipPath='';host.style.maskImage='url("#'+current.masks.get(key)!.mask.id+'")';}
      }
    }
    return;
  }
  for(const [key,surfaces] of current.surfaces)for(const {host} of surfaces){
    if(!host.style.clipPath)continue;
    host.style.clipPath='';
    host.style.maskImage='url("#'+current.masks.get(key)!.mask.id+'")';
  }
  for(const wave of current.model.waves){
    const radius=paletteRadius(wave,now).toFixed(2);
    for(const definition of current.masks.values())definition.circles.get(wave)?.setAttribute('r',radius);
  }
}
const tileAnimations=new WeakMap<HTMLElement,Animation>();
function syncControls(current:Layers,themeChanged:boolean){
  const originals=Array.from(document.querySelectorAll<HTMLElement>('.theme-option,.accent-option'));
  const start=document.timeline.currentTime,duration=Math.round(360*motionSpeedMultiplier(document.documentElement.dataset.motionSpeed));
  for(const surfaces of current.surfaces.values())for(const surface of surfaces){
    if(surface.host.classList.contains('palette-background'))continue;
    originals.forEach(original=>{
      const copy=surface.body.querySelector<HTMLElement>('[data-palette-value="'+original.dataset.paletteValue+'"]');if(!copy)return;
      copy.setAttribute('aria-pressed',original.getAttribute('aria-pressed')??'false');
      if(copy.classList.contains('theme-option')){
        const label=copy.lastElementChild;if(!label)return;Array.from(label.querySelectorAll(':scope > svg')).slice(1).forEach(check=>check.remove());
        const check=original.lastElementChild?.querySelectorAll(':scope > svg')[1];if(check)label.append(check.cloneNode(true));
      }
      if(original.getAttribute('aria-pressed')!=='true'||copy.classList.contains('theme-option')!==themeChanged)return;
      const target=copy.querySelector<HTMLElement>(themeChanged?'.theme-preview':'.accent-swatch');if(!target)return;
      try{
        // getAnimations() forces pending layout on each cloned surface.
        tileAnimations.get(target)?.cancel();
        const animation=target.animate([{opacity:.78},{opacity:1}],{duration,easing:'cubic-bezier(.22,1,.36,1)'});tileAnimations.set(target,animation);animation.id='codepath-palette-tile';if(typeof start==='number')animation.startTime=start;
      }catch{/* Optional tile feedback must never interrupt a palette change. */}
    });
  }
}
function clear(current:Layers){
  if(layers!==current)return;layers=undefined;cancelAnimationFrame(current.frame);current.observer.disconnect();current.finishBackground();
  current.content.style.opacity=current.opacity;for(const surfaces of current.surfaces.values())surfaces.forEach(surface=>surface.remove());for(const definition of current.masks.values())definition.svg.remove();current.uiGroup.remove();current.backgroundGroup.remove();delete document.documentElement.dataset.paletteTransition;
}
function stop(){if(layers)clear(layers);themeReveal?.stop();}
window.addEventListener('hashchange',stop);window.addEventListener('resize',stop);
window.addEventListener('blur',stop);
document.addEventListener('pointerdown',event=>{
  // A second press can miss a moving button by a few pixels. Only an
  // actual competing action should dismiss the outgoing scene.
  if (themeReveal && event.target instanceof Element &&
      !event.target.closest('[data-palette-control]') &&
      event.target.closest('button,a[href],input,textarea,select,summary,[role="button"],[role="switch"],[role="slider"],[contenteditable="true"]')) themeReveal.stop();
  if(!layers||!(event.target instanceof Element)||event.target.closest('[data-palette-control],.theme-option,.accent-option'))return;
  // An imprecise tap in a palette gutter is not a new action: keep every front.
  if(event.target.closest('button,a[href],input,textarea,select,[role="button"],[role="switch"],[role="slider"],[contenteditable="true"]'))stop();
},true);
document.addEventListener('focusin',event=>{
  if(layers&&event.target instanceof Element&&!event.target.closest('[data-palette-control],.theme-option,.accent-option')&&event.target.closest('button,a[href],input,textarea,select,[role="button"],[role="switch"],[contenteditable="true"]'))stop();
},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape')stop();},true);
function update(current:Layers,now:number){
  if(layers!==current)return;
  if(settleCoveredWaves(current.model,now))refreshMasks(current);
  if(!current.model.waves.length){clear(current);return;}
  if(current.pendingScroll){
    // Keep viewport-fixed controls anchored. Relative positioning here, unlike a
    // transform, doesn't introduce a new containing block for the dock.
    current.uiGroup.style.setProperty('--palette-top',-current.scrollY+'px');
    current.uiGroup.style.setProperty('--palette-left',-current.scrollX+'px');
    current.pendingScroll=false;
  }
  drawMasks(current,now);
  current.frame=requestAnimationFrame(time=>update(current,time));
}
window.addEventListener('scroll',()=>{
  themeReveal?.scroll();
  if(!layers)return;
  layers.scrollX=window.scrollX;
  layers.scrollY=window.scrollY;
  layers.pendingScroll=true;
},{passive:true});
type ThemePreference = 'light' | 'dark' | 'system';
type MobileReveal = {
  target?: 'light' | 'dark';
  retarget: (theme:ThemePreference, commit:()=>void)=>void;
  settle: ()=>void;
};
let mobileReveal: MobileReveal | undefined;
// During a reversal the live tree still holds the incoming palette. Resolve
// the next tap from the user's latest choice, including taps before ready.
export function nextToolbarTheme(dark: boolean) {
  const current = mobileReveal?.target ?? (dark ? 'dark' : 'light');
  return current === 'dark' ? 'light' : 'dark';
}

function compactTransition(commit: () => void, preference?:ThemePreference) {
  const root = document.documentElement;
  const point = origin ?? (preference ? {x:innerWidth/2,y:innerHeight/2,at:performance.now(),toolbar:false} : undefined);
  origin = undefined;
  stop();
  if (mobileReveal) {
    if (preference && mobileReveal.target) return mobileReveal.retarget(preference,commit);
    mobileReveal.settle();
  }
  const target = preference && resolvedTheme(preference);
  if (target === root.dataset.theme || !point ||
      root.dataset.motion !== 'on' || root.dataset.motionLevel === 'minimal' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.querySelector('.accent-wheel-control[data-dragging],dialog[open],.monaco-editor:focus-within,iframe:focus')) {
    commit();
    return;
  }
  const content=document.querySelector<HTMLElement>('.app-shell,.setup-screen');
  const backdrop=document.querySelector<HTMLElement>('.app-backdrop');
  const canvas=document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas');
  if (!content || !backdrop || !canvas || !canClipCircle || !('adoptedStyleSheets' in ShadowRoot.prototype)) {
    commit();
    return;
  }
  const speed=motionSpeedMultiplier(root.dataset.motionSpeed);
  const duration=Math.round((root.dataset.motionStyle==='airy'?740:root.dataset.motionStyle==='spring'?590:650)*speed);
  let pending:(()=>void)|undefined=target ? commit : undefined;
  let applied=false;
  const end=()=>{
    if(mobileReveal!==current)return;
    mobileReveal=undefined;
    if (pending) {
      root.dataset.homeReveal='true';
      try {
        flushSync(pending);
        // Resolve the final styles before restoring transition-property.
        for (const animation of root.getAnimations({subtree:true})) {
          if (typeof CSSTransition !== 'undefined' && animation instanceof CSSTransition && /color|^(fill|stroke)$/.test(animation.transitionProperty)) animation.finish();
        }
      } finally { delete root.dataset.homeReveal; }
    }
    delete root.dataset.mobileReveal;
  };
  // Cancelling before completion must never apply the intermediate theme.
  origin=point;
  const scene=beginThemeReveal(content,backdrop,canvas,{duration,end,preview:target});
  origin=undefined;
  const current:MobileReveal={
    target,
    retarget(theme,change){
      current.target=resolvedTheme(theme);
      pending=current.target===target ? change : undefined;
      scene.direction(current.target===target);
    },
    settle:scene.stop
  };
  mobileReveal=current;
  try { scene.advance(()=>{applied=true;flushSync(commit);}); }
  catch { scene.stop(); if(!target && !applied)flushSync(commit); }
}
export function transitionPalette(commit:()=>void, preference?:ThemePreference){
  if (compactPalette() || mobileReveal) return compactTransition(commit, preference);
  if(document.querySelector('.accent-wheel-control[data-dragging]')){
    origin=undefined;
    stop();
    return flushSync(commit);
  }
  const root=document.documentElement,change=()=>flushSync(commit),content=document.querySelector<HTMLElement>('.app-shell,.setup-screen'),backdrop=document.querySelector<HTMLElement>('.app-backdrop'),canvas=document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas');

  if (!layers && backdrop && canvas && canClipCircle && 'adoptedStyleSheets' in ShadowRoot.prototype && content?.matches('.app-shell') && (origin?.toolbar ?? true) &&
      !document.querySelector('dialog[open],.monaco-editor,iframe') && root.dataset.motion === 'on' && root.dataset.motionLevel !== 'minimal' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const reveal = themeReveal ??= beginThemeReveal(content,backdrop,canvas);
    origin = undefined;
    try { reveal.advance(change); } catch (error) { reveal.stop(); throw error; }
    return;
  }
  themeReveal?.stop();
  if(!content||!backdrop||!canvas||!CSS.supports('mask-composite','intersect')||!('adoptedStyleSheets' in ShadowRoot.prototype)||document.querySelector('.monaco-editor,.iframe-container,.theory-example iframe')||root.dataset.motion!=='on'||matchMedia('(prefers-reduced-motion: reduce)').matches){stop();change();return;}
  if(!layers){
    const width=innerWidth,height=innerHeight,scrollX=window.scrollX,scrollY=window.scrollY;
    const liveWelcome = content.classList.contains('onboarding-scene');
    const template = liveWelcome ? content : visibleCopy(document.getElementById('root')!);
    const model:PaletteWaves={base:paint(),waves:[]},observer=new MutationObserver(()=>{if(root.dataset.motion!=='on')stop();});
    const uiGroup=document.createElement('div'),backgroundGroup=document.createElement('div');uiGroup.className='palette-ui-group';backgroundGroup.className='palette-background-group';uiGroup.style.cssText='position:fixed;inset:0;z-index:2147483000;pointer-events:none;isolation:isolate';backgroundGroup.style.cssText='position:absolute;inset:0;z-index:0;pointer-events:none;isolation:isolate';document.body.append(uiGroup);backdrop.append(backgroundGroup);
    const current:Layers={liveWelcome,masks:new Map(),model,template,sheet:surfaceSheet(),content,backdrop,uiGroup,backgroundGroup,width,height,scrollX,scrollY,pendingScroll:true,opacity:content.style.opacity,surfaces:new Map(),frame:0,observer,finishBackground:beginBackgroundWaves(canvas,model)};layers=current;
    if (!liveWelcome) {
      current.surfaces.set(model.base.key,[createSurface(current,model.base.key,false),createSurface(current,model.base.key,true)]);
      content.style.opacity='0';
    }
    observer.observe(root,{attributes:true,attributeFilter:['data-motion']});root.dataset.paletteTransition='true';
  }
  const current=layers;
  if (current.liveWelcome) {
    const previous = current.model.waves.at(-1)?.paint ?? current.model.base;
    if (!current.surfaces.has(previous.key)) {
      current.surfaces.set(previous.key, [createSurface(current, previous.key, false)]);
    }
  }
  change();
  const target=paint(),now=performance.now();
  const {width,height}=current;
  const point=origin&&now-origin.at<1500?origin:{x:width-48,y:32},x=Math.max(0,Math.min(width,point.x)),y=Math.max(0,Math.min(height,point.y));
  origin=undefined;
  if (!current.model.waves.length && target.key===current.model.base.key) { clear(current);return; }
  // Masks and canvas share this ordered timeline. Reuse surfaces per colour.
  startWave(current,target,x,y,now);
  // Share one RAF with all existing fronts, even for a burst of clicks.
  if(!current.frame)current.frame=requestAnimationFrame(time=>update(current,time));
}

function startWave(current:Layers,target:PalettePaint,x:number,y:number,now:number){
  const previousTheme=(current.model.waves.at(-1)?.paint??current.model.base).options.theme;
  if(!current.liveWelcome && !current.surfaces.has(target.key))current.surfaces.set(target.key,[createSurface(current,target.key,false),createSurface(current,target.key,true)]);
  // On Welcome the real interactive page supplies the newest palette.
  // Only mask the older colours over it, including on a rapid reversal.
  if (current.liveWelcome) {
    for (const [key, [ui]] of current.surfaces) {
      ui.host.style.visibility = key === target.key ? 'hidden' : 'visible';
    }
  }
  const {width,height}=current;
  // Keep the short settings wipe close to the toolbar's 570 ms transition.
  // Welcome uses its own longer choreography.
  const duration = current.liveWelcome ? 1200 : width < 760 ? 640 : 780;
  const wave:PaletteWave={paint:target,x,y,radius:Math.hypot(Math.max(x,width-x),Math.max(y,height-y)),start:now,duration:Math.round(duration*motionSpeedMultiplier(document.documentElement.dataset.motionSpeed))};
  current.model.waves.push(wave);refreshMasks(current);syncControls(current,previousTheme!==target.options.theme);
}
