import { t } from "../i18n/locale";
import { isAndroidPreview } from '../platform/environment';
import { Check, Monitor, Moon, Palette, Sun, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {installCustomFont,restoreCustomFont} from '../appearance/custom-font';
import { accentPalettes, appearanceSettings, appearanceTokens, resolvedTheme, type SoundPreset } from '../appearance/settings';
import { interfaceFonts, type InterfaceFont, type TypographyPreferences } from '../appearance/typography';
import { configureSound, playSound, prepareSound } from '../audio/interface-sounds';
import type { InterfaceSound } from '../audio/interface-sounds';
import { soundPresets } from '../audio/sound-presets';
import { soundDuration } from '../audio/sound-design';
import { useLearning } from '../state/learning-context';
import { previewBackgroundAccent } from '../appearance/background-renderer';
import { Button, SectionTitle } from './ui';
import { Select } from './Select';
import { BackgroundSettings } from './BackgroundSettings';
import { MotionSettings } from './MotionSettings';

export function AppearanceSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [audioStatus, setAudioStatus] = useState('');
  const [customThemeOpen, setCustomThemeOpen] = useState(false);
  const [customFontName,setCustomFontName]=useState(''),[fontStatus,setFontStatus]=useState(''),[fontLoading,setFontLoading]=useState(false);
  const fontInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{let active=true;void restoreCustomFont().then(saved=>{if(active&&saved)setCustomFontName(saved.name);});return()=>{active=false;};},[]);
  const [previewKind, setPreviewKind] = useState<InterfaceSound>('tap');
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  const previewAccent=(hex:string)=>{
    const palette=appearanceTokens(resolvedTheme(profile.settings.theme),value.accent,false,hex);
    for(const [key,color] of Object.entries(palette))document.documentElement.style.setProperty(key,color);
    const canvas=document.querySelector<HTMLCanvasElement>('.app-backdrop-canvas');
    if(canvas)previewBackgroundAccent(canvas,palette['--accent']);
  };
  const typography = (patch: Partial<TypographyPreferences>) => update({ typography: { ...value.typography, ...patch } });
  const sound = (patch: Partial<typeof value.sounds>) => {
    const sounds = { ...value.sounds, ...patch }; configureSound(sounds); update({ sounds });
  };
  async function previewSound() {
    const ready = await prepareSound(value.sounds);
    setAudioStatus(ready && playSound(previewKind, { preview: true }) ? "" : t("Не удалось воспроизвести звук"));
  }
  return <>
    <section className="settings-section"><SectionTitle title={t("Цвета и тема")} />
      <div className="theme-options">{(['dark', 'light', 'system'] as const).map(theme => <button key={theme} className="theme-option" data-palette-value={'theme:'+theme} aria-pressed={profile.settings.theme === theme && !customThemeOpen} onClick={() => { setCustomThemeOpen(false); updateSettings({ theme, appearance: { ...value, holiday: false } }); }}>
        <span className={'theme-preview preview-' + theme}><i /><span><b /><b /><b /></span></span>
        <span>{theme === 'dark' ? <Moon size={17} /> : theme === 'light' ? <Sun size={17} /> : <Monitor size={17} />} {theme === 'dark' ? t("Тёмная") : theme === 'light' ? t("Светлая") : t("Как в системе")}{profile.settings.theme === theme && <Check size={17} />}</span>
      </button>)}<button type="button" className="theme-option custom-theme-option" aria-expanded={customThemeOpen} aria-pressed={customThemeOpen} onClick={() => setCustomThemeOpen(open => !open)}>
        <span className="theme-preview preview-custom" style={{ '--custom-theme-accent': value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0] } as CSSProperties}><i/><span><b/><b/><b/></span></span>
        <span><Palette size={17}/>{t('Своя тема')}<span className="accent-swatch" aria-hidden="true" style={{ '--swatch': value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0] } as CSSProperties}/></span>
      </button>
      </div>
      {customThemeOpen && <div className="custom-theme-palette" role="group" aria-label={t('Палитра своей темы')}><p>{t('Выбери основной цвет — панели, кнопки, графики и состояния интерфейса используют общую палитру.')}</p><ColorWheel color={value.customAccent??accentPalettes[value.accent][resolvedTheme(profile.settings.theme)][0]} onPreview={previewAccent} onChange={hex=>update({customAccent:hex,holiday:false})}/></div>}
      <div className="setting-row snow-setting-tile"><h3>{t('Падающий снег')}</h3><button className="toggle" role="switch" type="button" aria-label={t('Падающий снег')} aria-checked={value.snow === true} onClick={() => update({ snow: !value.snow })}><span /></button></div>
    </section>
    <BackgroundSettings />
    <section className="settings-section"><SectionTitle title={t("Шрифты интерфейса")} />
      <div className="interface-fonts" role="group" aria-label={t("Шрифт интерфейса")}>{(Object.entries(interfaceFonts) as [InterfaceFont, typeof interfaceFonts.system][]).filter(([id])=>id!=='custom'||customFontName).map(([id, font]) => <button type="button" className="interface-font-card" key={id} aria-pressed={value.typography.font === id} onClick={() => typography({ font: id })} style={{ fontFamily: font.stack }}><span>{t("Аа")}</span><strong>{id==='custom'?customFontName:font.title}</strong>{value.typography.font === id && <Check size={16} />}</button>)}<button type="button" className="interface-font-card custom-font-add" disabled={fontLoading} onClick={()=>fontInput.current?.click()}><span aria-hidden="true">+</span><strong>{t(fontLoading?'Загружаем шрифт…':'Добавить свой шрифт')}</strong></button></div>
      <input ref={fontInput} type="file" hidden accept=".woff,.woff2,.ttf,.otf,font/woff,font/woff2,font/ttf,font/otf" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file)return;setFontLoading(true);setFontStatus('');void installCustomFont(file).then(name=>{setCustomFontName(name);typography({font:'custom'});setFontStatus(t('Шрифт добавлен'));}).catch(error=>setFontStatus(error instanceof Error?error.message:t('Не удалось добавить шрифт'))).finally(()=>setFontLoading(false));}}/>
      {fontStatus&&<p className="settings-small-print" role="status">{fontStatus}</p>}
      <div className="typography-sample" aria-label={t("Пример шрифтов интерфейса")}><span className="eyebrow">{t("ПРЕДПРОСМОТР")}</span><h3>{t("Пример заголовка")}</h3><p>{t("Так будут выглядеть текст и заголовки с выбранным шрифтом")}</p></div>
    </section>
    <MotionSettings />
    {isAndroidPreview() && <section className="settings-section"><SectionTitle title={t("Звуки интерфейса")} />
      <div className="setting-row"><div><h3>{t("Звуки")}</h3><p>{t("Короткие звуковые отклики на нажатия и успехи в обучении. Можно выключить в любой момент. Ввод текста остаётся беззвучным.")}</p></div><button className="toggle" role="switch" aria-label={t("Звуки интерфейса")} aria-checked={value.sounds.enabled} onClick={() => { const sounds = { ...value.sounds, enabled: !value.sounds.enabled }; void prepareSound(sounds); update({ sounds }); setAudioStatus(''); }}><span /></button></div>
      <fieldset className="sound-controls" disabled={!value.sounds.enabled}>
      <label className="appearance-select">{t("Звуковой пресет")}<Select disabled={!value.sounds.enabled} label={t("Звуковой пресет")} value={value.sounds.preset ?? 'soft'} onChange={preset => { sound({ preset: preset as SoundPreset }); setAudioStatus(''); }} options={Object.entries(soundPresets).map(([id, preset]) => ({ value: id, label: preset.title }))} /></label>
      <p className="settings-small-print">{soundPresets[value.sounds.preset ?? 'soft'].description}</p>
      <label className="appearance-select">{t("Что прослушать")}<Select disabled={!value.sounds.enabled} label={t("Что прослушать")} value={previewKind} onChange={kind => { setPreviewKind(kind as InterfaceSound); setAudioStatus(''); }} options={[{ value: 'preview', label: t("Короткое касание (образец)") }, { value: 'tap', label: t("Нажатие кнопки") }, { value: 'toggle', label: t("Переключатель") }, { value: 'selection', label: t("Выбор предмета") }, { value: 'tab', label: t("Переключение вкладки") }, { value: 'navigation', label: t("Переход на страницу") }, { value: 'expand', label: t("Открытие панели") }, { value: 'run', label: t("Запуск кода") }, { value: 'check', label: t("Проверка решения") }, { value: 'exercise', label: t("Правильный ответ") }, { value: 'error', label: t("Ошибка") }, { value: 'lesson', label: t("Завершение урока") }, { value: 'skill', label: t("Освоенный навык") }]} /></label>
      <p className="settings-small-print">{Object.keys(soundPresets).length}{t(" пресетов · выбранный сценарий: ")}{soundDuration(value.sounds.preset ?? 'soft', previewKind).toFixed(2)}{t(" с. Предпросмотр использует тот же сигнал, что и само действие.")}</p>
      <div className="sound-volume"><label htmlFor="interface-volume">{t("Громкость звуков · ")}{Math.round(value.sounds.volume * 100)}%</label><input id="interface-volume" type="range" min="0" max="100" step="1" disabled={!value.sounds.enabled} value={Math.round(value.sounds.volume * 100)} onChange={event => sound({ volume: Number(event.target.value) / 100 })} /><Button data-sound-preview variant="secondary" disabled={!value.sounds.enabled || value.sounds.volume === 0} onClick={() => void previewSound()}><Volume2 size={16} />{t("Прослушать")}</Button></div>
      </fieldset>
      <p role="status" className="settings-small-print">{audioStatus}</p>
    </section>}
  </>;
}

function colorFromHsv(h:number,s:number,v:number) {
  const c=v*s, x=c*(1-Math.abs((h/60)%2-1)), m=v-c;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return '#'+[r,g,b].map(channel=>Math.round((channel+m)*255).toString(16).padStart(2,'0')).join('');
}
function hsvFromColor(hex:string) {
  const [r,g,b]=hex.slice(1).match(/../g)!.map(value=>parseInt(value,16)/255), max=Math.max(r,g,b), min=Math.min(r,g,b), delta=max-min;
  const h=delta===0?0:max===r?60*(((g-b)/delta)%6):max===g?60*((b-r)/delta+2):60*((r-g)/delta+4);
  return {h:(h+360)%360,s:max===0?0:delta/max,v:max};
}
function ColorWheel({color,onPreview,onChange}:{color:string;onPreview:(hex:string)=>void;onChange:(hex:string)=>void}) {
  const initial=hsvFromColor(color), [hue,setHue]=useState(initial.h), [saturation,setSaturation]=useState(initial.s), [brightness,setBrightness]=useState(initial.v);
  const hsv=useRef({h:initial.h,s:initial.s,v:initial.v}), pending=useRef(hsv.current), frame=useRef(0), dragging=useRef(false), keyboard=useRef(false), committedColor=useRef(color), callbacks=useRef({onPreview,onChange});
  useEffect(()=>{const next=hsvFromColor(color);committedColor.current=color;cancelAnimationFrame(frame.current);frame.current=0;hsv.current=next;pending.current=next;dragging.current=false;keyboard.current=false;setHue(next.h);setSaturation(next.s);setBrightness(next.v);},[color]);
  useEffect(()=>{callbacks.current={onPreview,onChange};},[onPreview,onChange]);
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);if(dragging.current||keyboard.current)callbacks.current.onPreview(committedColor.current);},[]);
  const publish=(next:{h:number;s:number;v:number})=>{hsv.current=next;pending.current=next;if(frame.current)return;frame.current=requestAnimationFrame(()=>{frame.current=0;const value=pending.current;setHue(value.h);setSaturation(value.s);setBrightness(value.v);onPreview(colorFromHsv(value.h,value.s,value.v));});};
  const finish=()=>{if(!dragging.current&&!keyboard.current)return;dragging.current=false;keyboard.current=false;cancelAnimationFrame(frame.current);frame.current=0;const value=hsv.current,hex=colorFromHsv(value.h,value.s,value.v);setHue(value.h);setSaturation(value.s);setBrightness(value.v);onPreview(hex);onChange(hex);};
  const pickHue=(event:ReactPointerEvent<HTMLDivElement>)=>{const rect=event.currentTarget.getBoundingClientRect(),dx=event.clientX-(rect.left+rect.width/2),dy=event.clientY-(rect.top+rect.height/2),radius=Math.min(rect.width,rect.height)/2,s=Math.min(1,Math.hypot(dx,dy)/radius),angle=Math.atan2(dy,dx)*180/Math.PI;publish({...hsv.current,h:(angle+450)%360,s});};
  const pickTone=(event:ReactPointerEvent<HTMLDivElement>)=>{const rect=event.currentTarget.getBoundingClientRect();publish({...hsv.current,v:1-Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))});};
  const handlePointer=(event:ReactPointerEvent<HTMLDivElement>,pick:(event:ReactPointerEvent<HTMLDivElement>)=>void)=>{if(event.type==='pointerdown'){dragging.current=true;event.currentTarget.setPointerCapture(event.pointerId);}if(event.buttons!==0||event.type==='pointerdown')pick(event);};
  const keyAdjust=(event:ReactKeyboardEvent<HTMLDivElement>,kind:'hue'|'tone')=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();event.stopPropagation();keyboard.current=true;const delta=event.key==='ArrowRight'||event.key==='ArrowUp'?1:-1;publish(kind==='hue'?{...hsv.current,h:(hsv.current.h+delta*3+360)%360}:{...hsv.current,s:Math.max(0,Math.min(1,hsv.current.s+(event.key==='ArrowLeft'||event.key==='ArrowRight'?delta*.02:0))),v:Math.max(0,Math.min(1,hsv.current.v+(event.key==='ArrowUp'||event.key==='ArrowDown'?delta*.02:0)))});};
  const hex=colorFromHsv(hue,saturation,brightness),angle=(hue-90)*Math.PI/180,markerX=50+Math.cos(angle)*saturation*47,markerY=50+Math.sin(angle)*saturation*47,[copied,setCopied]=useState(false);
  const copy=async()=>{try{await navigator.clipboard.writeText(hex.toUpperCase());setCopied(true);window.setTimeout(()=>setCopied(false),2000);}catch{/* Clipboard access may be unavailable in insecure contexts. */}};
  return <div className="accent-wheel-control"><div className="color-wheel-row"><div className="color-wheel" role="slider" tabIndex={0} aria-label={t('Выбор цвета')} aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(hue)} aria-valuetext={`${hex.toUpperCase()}, ${Math.round(saturation*100)}% ${t('Насыщенность')}`} onPointerDown={event=>handlePointer(event,pickHue)} onPointerMove={event=>handlePointer(event,pickHue)} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={event=>keyAdjust(event,'hue')} onKeyUp={finish} onBlur={finish}><span className="color-wheel-marker" style={{left:`${markerX}%`,top:`${markerY}%`}}/></div><div className="color-brightness" role="slider" tabIndex={0} aria-label={t('Яркость')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(brightness*100)} style={{'--wheel-hue':`hsl(${hue} 100% 50%)`,'--brightness-y':`${(1-brightness)*100}%`} as CSSProperties} onPointerDown={event=>handlePointer(event,pickTone)} onPointerMove={event=>handlePointer(event,pickTone)} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={event=>keyAdjust(event,'tone')} onKeyUp={finish} onBlur={finish}><span/></div></div><div className="accent-wheel-current"><span style={{backgroundColor:hex}} aria-hidden="true"/><span>{t('Текущий цвет')}</span><code>{hex.toUpperCase()}</code><button type="button" onClick={()=>void copy()}>{copied?t('Скопировано ✓'):t('Скопировать')}</button></div></div>;
}
