import { Select } from './Select';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { applyGlass, clearGlass, effectiveGlassQuality, glassSettings, type Glass, type GlassQuality } from '../appearance/glass';
import { appearanceSettings } from '../appearance/settings';
import { useInterfaceLanguage } from '../i18n/locale';
import { useLearning } from '../state/learning-context';
import { LiquidSwitch } from './LiquidSwitch';

const controls = [
  ['refraction','Преломление','Refraction'], ['frost','Матовость','Frost'],
  ['blur','Размытие','Blur'], ['edge','Свет кромки','Edge light'],
] as const;
const styles = {
  clear: [70,10,0,30], satin:[36,46,32,22], crystal:[88,6,4,65],
};
type Style = keyof typeof styles;

export function GlassSettings() {
  const { profile, updateSettings } = useLearning();
  const en = useInterfaceLanguage() === 'en';
  const value = appearanceSettings(profile.settings.appearance);
  const saved = glassSettings(value.glass);
  const [draft, setDraft] = useState<Glass>();
  const pending = useRef<Glass | null>(null);
  const frame = useRef(0);
  const g = draft ?? saved;
  const low = effectiveGlassQuality(g.quality) === 'low';
  const style = (Object.keys(styles) as Style[]).find(name => controls.every(([key], i) => styles[name][i] === g[key])) ?? 'custom';
  const commit = (next:Glass) => {
    cancelAnimationFrame(frame.current);
    frame.current=0;
    pending.current=null;
    setDraft(undefined);
    updateSettings({appearance:{...value,glass:next}});
  };
  const finish = () => { if (pending.current) commit(pending.current); };
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    if (pending.current) applyGlass(saved);
  }, [profile.settings.appearance]);
  const preview = (next:Glass) => {
    pending.current = next;
    if (!frame.current) frame.current=requestAnimationFrame(() => {
      frame.current=0;
      if (pending.current) { applyGlass(pending.current); setDraft(pending.current); }
    });
  };
  const lens = en?'Tab lens':'Линза вкладок';
  return <section className="settings-section glass-settings" aria-labelledby="glass-title">
    <div className="setting-row"><h2 id="glass-title">Liquid Glass</h2>
      <LiquidSwitch label="Liquid Glass" checked={g.enabled} onChange={enabled=>commit({...g,enabled})}/>
    </div>
    <div className="setting-row"><h3>{lens}</h3>
      <LiquidSwitch label={lens} disabled={!g.enabled} checked={g.lens} onChange={lens=>commit({...g,lens})}/>
    </div>
    <details className="glass-details">
      <summary>{en?'Customize glass':'Настроить стекло'}<ChevronDown size={17}/></summary>
      <fieldset disabled={!g.enabled}>
        <div className="glass-select">
          <span>{en?'Style':'Стиль'}</span>
          <Select label={en?'Style':'Стиль'} value={style} disabled={!g.enabled}
            options={[
              {value:'clear',label:en?'Clear':'Прозрачный'},
              {value:'satin',label:en?'Frosted':'Матовый'},
              {value:'crystal',label:en?'Crystal':'Кристалл'},
              ...(style==='custom'?[{value:'custom',label:en?'Custom':'Свой',disabled:true}]:[]),
            ]}
            onChange={key=>{
              const [refraction,frost,blur,edge]=styles[key as Style];
              commit({...g,refraction,frost,blur,edge});
            }}/>
        </div>
        {low && <p className="glass-quality-note">{en ? 'Choose Medium or High for refraction and blur' : 'Для преломления и размытия выбери среднее или высокое качество'}</p>}
        {controls.map(([key,ru,english])=>{
          const label = en?english:ru;
          const inactive = low && (key === 'blur' || key === 'refraction');
          return <div className="glass-slider" key={key}>
            <label htmlFor={'glass-'+key}>{label}<output>{inactive ? (en ? 'Off' : 'Выкл') : g[key]+'%'}</output></label>
            <input id={'glass-'+key} type="range" disabled={inactive} min={0} max={100} value={g[key]} aria-label={label}
              style={{backgroundSize:g[key]+'% 100%'}}
              onChange={e=>{const next={...g,[key]:e.target.valueAsNumber}; if(e.currentTarget.matches(':active')) preview(next); else commit(next);}}
              onPointerUp={finish} onPointerCancel={finish} onKeyUp={finish} onBlur={finish}/>
            <button type="button" disabled={inactive} aria-label={(en?'Reset ':'Сбросить ')+label} onClick={()=>commit({...g,[key]:clearGlass[key]})}><RotateCcw size={17}/></button>
          </div>;
        })}
        <div className="glass-select">
          <span>{en?'Effects quality':'Качество эффектов'}</span>
          <Select label={en?'Effects quality':'Качество эффектов'} disabled={!g.enabled} value={g.quality}
            options={['auto','high','medium','low'].map((value,i)=>({value,
              label:(en?['Auto','High','Medium','Low']:['Авто','Высокое','Среднее','Низкое'])[i]}))}
            onChange={quality=>commit({...g,quality:quality as GlassQuality})}/>
        </div>
      </fieldset>
    </details>
  </section>;
}
