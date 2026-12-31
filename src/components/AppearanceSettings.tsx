import { LiquidSwitch } from './LiquidSwitch';
import { GlassSettings } from './GlassSettings';
import { rememberPaletteOrigin } from '../appearance/palette-transition';
import { t } from "../i18n/locale";
import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {installCustomFont,restoreCustomFont} from '../appearance/custom-font';
import { accentPalettes, appearanceSettings, appearanceTokens, resolvedTheme } from '../appearance/settings';
import { interfaceFonts, type InterfaceFont, type TypographyPreferences } from '../appearance/typography';
import { useLearning } from '../state/learning-context';
import { previewBackgroundAccent } from '../appearance/background-renderer';
import { SectionTitle } from './ui';
import { BackgroundSettings } from './BackgroundSettings';
import { MotionSettings } from './MotionSettings';
import { brightnessFromWheelPointer, colorFromHsv, hsvFromColor, hsvFromWheelPointer } from '../appearance/color-wheel';

export function AppearanceSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [customThemeOpen, setCustomThemeOpen] = useState(false);
  const [customFontName,setCustomFontName]=useState(''),[fontStatus,setFontStatus]=useState(''),[fontLoading,setFontLoading]=useState(false);
  const fontInput=useRef<HTMLInputElement>(null);
  const paletteBody=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!customThemeOpen || !paletteBody.current) return;
    const dock=document.querySelector<HTMLElement>('.mobile-nav');
    if(!dock?.offsetHeight) return;
    // Measure the expanded contents even while their grid row is opening.
    const body=paletteBody.current;
    const bottom=body.getBoundingClientRect().top+body.scrollHeight;
    const overlap=bottom-dock.getBoundingClientRect().top+20;
    if(overlap>0)window.scrollBy({top:Math.ceil(overlap),behavior:
      document.documentElement.dataset.motion==='on'&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  },[customThemeOpen]);
  useEffect(()=>{let active=true;void restoreCustomFont().then(saved=>{if(active&&saved)setCustomFontName(saved.name);});return()=>{active=false;};},[]);
  const update = (patch: Partial<typeof value>) => {
    const explored=new Set(profile.settings.exploredFeatures??[]);
    if(patch.customAccent)explored.add('custom-accent');
    updateSettings({ appearance: { ...value, ...patch }, exploredFeatures:Array.from(explored) });
  };
  const previewAccent=(hex:string)=>{
    const palette=appearanceTokens(resolvedTheme(profile.settings.theme),value.accent,false,hex);
    for(const [key,color] of Object.entries(palette)){
      document.documentElement.style.setProperty(key,color);
    }
    const canvas=document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas');
    if(canvas)previewBackgroundAccent(canvas,palette['--accent-original']);
  };
  const typography = (patch: Partial<TypographyPreferences>) => update({ typography: { ...value.typography, ...patch } });
  return <>
    <section id="settings-custom-accent" className="settings-section open-options"><SectionTitle title={t("Цвета и тема")} />
      <div className="theme-options">{(['dark', 'light', 'system'] as const).map(theme => <button key={theme} className="theme-option" data-palette-value={'theme:'+theme} aria-pressed={profile.settings.theme === theme} onClick={event => {
          rememberPaletteOrigin(event.currentTarget,event);
          updateSettings({ theme });
        }}>
        <span className={'theme-preview preview-' + theme}><i /><span><b /><b /><b /></span></span>
        <span>{theme === 'dark' ? <Moon size={17} /> : theme === 'light' ? <Sun size={17} /> : <Monitor size={17} />} {theme === 'dark' ? t("Тёмная") : theme === 'light' ? t("Светлая") : t("Как в системе")}</span>
      </button>)}<button type="button" className="theme-option custom-theme-option" aria-expanded={customThemeOpen} onClick={() => setCustomThemeOpen(open => !open)}>
        <span className="theme-preview preview-custom" style={{ '--custom-theme-accent': value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0] } as CSSProperties}><i/><span><b/><b/><b/></span></span>
        <span><Palette size={17}/>{t('Своя тема')}<span className="accent-swatch" aria-hidden="true" style={{ '--swatch': value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0] } as CSSProperties}/></span>
      </button>
      </div>
      <div className="custom-theme-palette-disclosure" data-open={customThemeOpen} aria-hidden={!customThemeOpen}>
        <div ref={paletteBody} className="custom-theme-palette-disclosure-inner" inert={!customThemeOpen}>
          <div className="custom-theme-palette" role="group" aria-label={t('Палитра своей темы')}>
            <ColorWheel color={value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0]} onPreview={previewAccent} onChange={hex=>update({customAccent:hex,holiday:false})}/>
          </div>
        </div>
      </div>
      <div className="setting-row snow-setting-tile"><h3>{t('Падающий снег')}</h3><LiquidSwitch label={t('Падающий снег')} checked={!!value.snow} onChange={snow => update({snow})} /></div>
    </section>
    <GlassSettings />
    <BackgroundSettings />
    <section id="settings-fonts" className="settings-section open-options"><SectionTitle title={t("Шрифты интерфейса")} />
      <div className="interface-fonts" role="group" aria-label={t("Шрифт интерфейса")}>{(Object.entries(interfaceFonts) as [InterfaceFont, typeof interfaceFonts.system][]).filter(([id])=>id!=='custom'||customFontName).map(([id, font]) => <button type="button" className="interface-font-card" key={id} aria-pressed={value.typography.font === id} onClick={() => typography({ font: id })} style={{ fontFamily: font.stack }}><span>{t("Аа")}</span><strong>{id==='custom'?customFontName:font.title}</strong></button>)}<button type="button" className="interface-font-card custom-font-add" disabled={fontLoading} onClick={()=>fontInput.current?.click()}><span aria-hidden="true">+</span><strong>{t(fontLoading?'Загружаем шрифт…':'Добавить свой шрифт')}</strong></button></div>
      <input ref={fontInput} type="file" hidden accept=".woff,.woff2,.ttf,.otf,font/woff,font/woff2,font/ttf,font/otf" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file)return;setFontLoading(true);setFontStatus('');void installCustomFont(file).then(name=>{setCustomFontName(name);typography({font:'custom'});setFontStatus(t('Шрифт добавлен'));}).catch(error=>setFontStatus(error instanceof Error&&!(error instanceof DOMException)?t(error.message):t('Не удалось добавить шрифт'))).finally(()=>setFontLoading(false));}}/>
      {fontStatus&&<p className="settings-small-print" role="status">{fontStatus}</p>}
      <div className="typography-sample" aria-label={t("Пример шрифтов интерфейса")}><span className="eyebrow">{t("ПРЕДПРОСМОТР")}</span><h3>{t("Пример заголовка")}</h3><p>{t("Так будут выглядеть текст и заголовки с выбранным шрифтом")}</p></div>
    </section>
    <MotionSettings />
  </>;
}

function ColorWheel({color,onPreview,onChange}:{color:string;onPreview:(hex:string)=>void;onChange:(hex:string)=>void}) {
  type HSV={h:number;s:number;v:number};
  const hsv=useRef<HSV>(hsvFromColor(color)),committed=useRef(color),callbacks=useRef({onPreview,onChange});
  const control=useRef<HTMLDivElement>(null),wheel=useRef<HTMLDivElement>(null),brightness=useRef<HTMLDivElement>(null),marker=useRef<HTMLSpanElement>(null),brightnessMarker=useRef<HTMLSpanElement>(null),swatch=useRef<HTMLSpanElement>(null),hexLabel=useRef<HTMLElement>(null);
  const frame=useRef(0),pointer=useRef<number|null>(null),pointerStart=useRef<{x:number;y:number}|null>(null),keyboard=useRef(false),[copied,setCopied]=useState(false);
  useEffect(()=>{callbacks.current={onPreview,onChange};},[onPreview,onChange]);
  const paint=(value:HSV,preview:boolean)=>{
    const hex=colorFromHsv(value.h,value.s,value.v),angle=(value.h-90)*Math.PI/180;
    marker.current?.style.setProperty('--wheel-hue',hex);
    if(marker.current){marker.current.style.left=`${50+Math.cos(angle)*value.s*50}%`;marker.current.style.top=`${50+Math.sin(angle)*value.s*50}%`;}
    if(wheel.current){wheel.current.setAttribute('aria-valuenow',String(Math.round(value.h)));wheel.current.setAttribute('aria-valuetext',`${hex.toUpperCase()}, ${Math.round(value.s*100)}% ${t('Насыщенность')}`);}
    if(brightness.current){brightness.current.style.setProperty('--wheel-hue',colorFromHsv(value.h,value.s,1));brightness.current.style.setProperty('--brightness-y',`${(1-value.v)*100}%`);brightness.current.setAttribute('aria-valuenow',String(Math.round(value.v*100)));}
    if(swatch.current)swatch.current.style.backgroundColor=hex;
    if(hexLabel.current)hexLabel.current.textContent=hex.toUpperCase();
    if(preview)callbacks.current.onPreview(hex);
  };
  useEffect(()=>{if(pointer.current!==null||keyboard.current)return;committed.current=color;
    // A black or nearly black RGB value cannot reconstruct the chosen hue.
    const {h,s,v}=hsv.current;
    if(colorFromHsv(h,s,v).toLowerCase()!==color.toLowerCase())hsv.current=hsvFromColor(color);
    paint(hsv.current,false);},[color]);
  useEffect(()=>{paint(hsv.current,false);},[]);
  // A single tap must leave the saved palette intact until the wave captures it.
  // During a drag the preview follows the pointer without mounting a wave per frame.
  const dragging=useRef(false);
  const queue=(value:HSV)=>{
    hsv.current=value;
    if(frame.current)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=0;
      paint(hsv.current,dragging.current);
    });
  };
  const settleMarker=()=>{const root=document.documentElement;if(root.dataset.motion!=='on'||matchMedia('(prefers-reduced-motion: reduce)').matches||!marker.current?.animate)return;const duration=parseFloat(getComputedStyle(root).getPropertyValue('--enter-duration'))||180,easing=getComputedStyle(root).getPropertyValue('--ease-surface').trim()||'cubic-bezier(.2,.8,.2,1)';for(const animation of marker.current.getAnimations())animation.cancel();marker.current.animate([{scale:1},{scale:1.2,offset:.56},{scale:1}],{duration:Math.min(420,Math.max(140,duration)),easing});};
  const finish=()=>{
    if(pointer.current===null&&!keyboard.current)return;
    pointer.current=null;
    pointerStart.current=null;
    keyboard.current=false;
    cancelAnimationFrame(frame.current);
    frame.current=0;
    const hex=colorFromHsv(hsv.current.h,hsv.current.s,hsv.current.v);
    committed.current=hex;
    paint(hsv.current,false);
    callbacks.current.onChange(hex);
    dragging.current=false;
    control.current?.removeAttribute('data-dragging');
    wheel.current?.removeAttribute('data-dragging');
    brightness.current?.removeAttribute('data-dragging');
    settleMarker();
  };
  const cancel=()=>{if(pointer.current===null&&!keyboard.current)return;pointer.current=null;pointerStart.current=null;keyboard.current=false;control.current?.removeAttribute('data-dragging');wheel.current?.removeAttribute('data-dragging');brightness.current?.removeAttribute('data-dragging');cancelAnimationFrame(frame.current);frame.current=0;dragging.current=false;hsv.current=hsvFromColor(committed.current);paint(hsv.current,true);};
  const pickHue=(event:ReactPointerEvent<HTMLDivElement>)=>queue(hsvFromWheelPointer(event.clientX,event.clientY,event.currentTarget.getBoundingClientRect(),hsv.current));
  const pickBrightness=(event:ReactPointerEvent<HTMLDivElement>)=>queue({...hsv.current,v:brightnessFromWheelPointer(event.clientY,event.currentTarget.getBoundingClientRect())});
  const begin=(event:ReactPointerEvent<HTMLDivElement>,pick:(event:ReactPointerEvent<HTMLDivElement>)=>void)=>{if(event.button!==0||!event.isPrimary||pointer.current!==null)return;event.preventDefault();dragging.current=false;rememberPaletteOrigin(event.currentTarget,{detail:1,clientX:event.clientX,clientY:event.clientY});pointer.current=event.pointerId;pointerStart.current={x:event.clientX,y:event.clientY};event.currentTarget.setPointerCapture(event.pointerId);pick(event);};
  const move=(event:ReactPointerEvent<HTMLDivElement>,pick:(event:ReactPointerEvent<HTMLDivElement>)=>void)=>{if(pointer.current!==event.pointerId)return;const start=pointerStart.current;if(start&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>3){dragging.current=true;control.current?.setAttribute('data-dragging','true');event.currentTarget.setAttribute('data-dragging','true');}pick(event);};
  // Only the contact that began this gesture may commit or cancel it.
  const release=(event:ReactPointerEvent<HTMLDivElement>,pick:(event:ReactPointerEvent<HTMLDivElement>)=>void)=>{
    if(pointer.current!==event.pointerId)return;
    pick(event);finish();
  };
  const keyAdjust=(event:ReactKeyboardEvent<HTMLDivElement>,kind:'hue'|'brightness')=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();event.stopPropagation();rememberPaletteOrigin(event.currentTarget,{detail:0,clientX:0,clientY:0});dragging.current=event.repeat;if(event.repeat)control.current?.setAttribute('data-dragging','true');keyboard.current=true;const value=hsv.current,delta=event.key==='ArrowRight'||event.key==='ArrowUp'?1:-1;queue(kind==='hue'?{...value,h:(value.h+delta*3+360)%360}:{...value,v:Math.max(0,Math.min(1,value.v+delta*.02))});};
  const copy=async()=>{try{await navigator.clipboard.writeText(colorFromHsv(hsv.current.h,hsv.current.s,hsv.current.v).toUpperCase());setCopied(true);window.setTimeout(()=>setCopied(false),2000);}catch{/* Clipboard access may be unavailable in insecure contexts. */}};
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);if(pointer.current!==null||keyboard.current)callbacks.current.onPreview(committed.current);},[]);
  return <div ref={control} className="accent-wheel-control">
    <div className="color-wheel-row">
      <div ref={wheel} className="color-wheel" role="slider" tabIndex={0} aria-label={t('Выбор цвета')} aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(hsv.current.h)} onPointerDown={event=>begin(event,pickHue)} onPointerMove={event=>move(event,pickHue)} onPointerUp={event=>release(event,pickHue)} onPointerCancel={event=>{if(pointer.current===event.pointerId)cancel();}} onLostPointerCapture={event=>{if(pointer.current===event.pointerId)finish();}} onKeyDown={event=>keyAdjust(event,'hue')} onKeyUp={finish} onBlur={finish}><span ref={marker} className="color-wheel-marker"/></div>
      <div ref={brightness} className="color-brightness" role="slider" tabIndex={0} aria-label={t('Яркость')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.current.v*100)} onPointerDown={event=>begin(event,pickBrightness)} onPointerMove={event=>move(event,pickBrightness)} onPointerUp={event=>release(event,pickBrightness)} onPointerCancel={event=>{if(pointer.current===event.pointerId)cancel();}} onLostPointerCapture={event=>{if(pointer.current===event.pointerId)finish();}} onKeyDown={event=>keyAdjust(event,'brightness')} onKeyUp={finish} onBlur={finish}><span ref={brightnessMarker}/></div>
    </div>
    <div className="accent-wheel-current"><span ref={swatch} style={{backgroundColor:color}} aria-hidden="true"/><span>{t('Текущий цвет')}</span><code ref={hexLabel}>{color.toUpperCase()}</code><button type="button" onClick={()=>void copy()}>{copied?t('Скопировано ✓'):t('Скопировать')}</button></div>
  </div>;
}
