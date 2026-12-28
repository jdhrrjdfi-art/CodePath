import { t } from "../i18n/locale";
import { Pause } from 'lucide-react';
import { useState } from 'react';
import { appearanceSettings } from '../appearance/settings';
import { motionStyles, type MotionStyle } from '../appearance/motion-presets';
import { MotionPreview } from './MotionPreview';
import { useLearning } from '../state/learning-context';
import { SectionTitle } from './ui';

export function MotionSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [sample, setSample] = useState(0);
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  return <section id="settings-motion" className="settings-section motion-settings" aria-labelledby="motion-settings-title">
    <SectionTitle title={t("Анимации и нажатия")} />
    <div className="setting-row"><div><h3 id="motion-settings-title">{t("Характер движения")}</h3><p>{t("Один стиль для страниц, карточек, меню и результатов. Фон выбирается отдельно. Движение не мешает вводу кода; системное уменьшение движения имеет приоритет.")}</p></div><button className="toggle" role="switch" aria-label={t("Анимации интерфейса")} aria-checked={value.motion} onClick={() => update({ motion: !value.motion })}><span /></button></div>
    <div className="motion-style-options" role="group" aria-label={t("Стиль анимаций")}>
      {(Object.entries(motionStyles) as [MotionStyle, typeof motionStyles.smooth][]).map(([id, style]) => <button type="button" key={id} className="motion-style-option" data-style={id} aria-label={t("Анимации: ") + style.title + '. ' + style.description} aria-pressed={value.motion && value.motionStyle === id} onClick={() => { update({ motion: true, motionStyle: id }); setSample(previous => previous + 1); }}>
        <span className="motion-style-art" aria-hidden="true"><i /><i /><i /><b /></span><span className="motion-style-title"><strong>{style.title}</strong></span><span className="motion-style-description">{style.description}</span>
      </button>)}
      <button type="button" className="motion-style-option" data-style="none" aria-label={t("Анимации: Без анимаций. Мгновенные переходы и неподвижный фон.")} aria-pressed={!value.motion} onClick={() => update({ motion: false })}><span className="motion-style-art motion-style-off" aria-hidden="true"><Pause size={28} /></span><span className="motion-style-title"><strong>{t("Без анимаций")}</strong></span><span className="motion-style-description">{t("Мгновенные переходы и неподвижный фон.")}</span></button>
    </div>
    <MotionPreview revision={sample}/>
  </section>;
}
