import { LiquidSwitch } from './LiquidSwitch';
import { useInterfaceLanguage } from '../i18n/locale';
import { glassSettings } from '../appearance/glass';
import { t } from "../i18n/locale";
import { Pause } from 'lucide-react';
import { appearanceSettings } from '../appearance/settings';
import { motionStyles, type MotionStyle } from '../appearance/motion-presets';
import { useLearning } from '../state/learning-context';
import { SectionTitle } from './ui';

export function MotionSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const en = useInterfaceLanguage() === 'en';
  const glass = glassSettings(value.glass);
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  return <section id="settings-motion" className="settings-section motion-settings" aria-labelledby="motion-settings-title">
    <SectionTitle title={t("Анимации и нажатия")} />
    <div className="setting-row"><div><h3 id="motion-settings-title">{t("Характер движения")}</h3></div><LiquidSwitch label={t("Анимации интерфейса")} checked={value.motion} onChange={motion=>update({motion})} /></div>
    <div className="motion-style-options" role="group" aria-label={t("Стиль анимаций")}>
      {(Object.entries(motionStyles) as [MotionStyle, typeof motionStyles.smooth][]).map(([id, style]) => <button type="button" key={id} className="motion-style-option" data-style={id} aria-label={t("Анимации: ") + style.title} aria-pressed={value.motion && value.motionStyle === id} onClick={() => update({ motion: true, motionStyle: id })}>
        <span className="motion-style-art" aria-hidden="true"><i /><i /><i /><b /></span><span className="motion-style-title"><strong>{style.title}</strong></span>
      </button>)}
      <button type="button" className="motion-style-option" data-style="none" aria-label={t("Анимации: Без анимаций")} aria-pressed={!value.motion} onClick={() => update({ motion: false })}><span className="motion-style-art motion-style-off" aria-hidden="true"><Pause size={28} /></span><span className="motion-style-title"><strong>{t("Без анимаций")}</strong></span></button>
    </div>
    <div className="setting-row"><h3>{en?'Liquid press':'Упругое нажатие'}</h3>
      <LiquidSwitch label={en?'Liquid press':'Упругое нажатие'} disabled={!value.motion} checked={glass.press}
        onChange={press=>update({glass:{...glass,press}})} />
    </div>
    <div className="glass-speed" role="group" aria-label={en?'Speed':'Скорость'}>
      {(['slow','normal','fast'] as const).map((speed,i)=><button key={speed} type="button"
        aria-pressed={value.motionSpeed===speed} disabled={!value.motion} onClick={()=>update({motionSpeed:speed})}>
        {(en?['Slow','Regular','Fast']:['Медленно','Обычно','Быстро'])[i]}</button>)}
    </div>
  </section>;
}
