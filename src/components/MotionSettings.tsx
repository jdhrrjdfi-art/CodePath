import { t } from "../i18n/locale";
import { Check, CircleCheck, Pause, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { appearanceSettings, type MotionLevel } from '../appearance/settings';
import { motionStyles, type MotionSpeed, type MotionStyle } from '../appearance/motion-presets';
import { useSurfaceMotion } from '../appearance/motion';
import { useLearning } from '../state/learning-context';
import { Button, SectionTitle } from './ui';
import { Select } from './Select';

export function MotionSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [sample, setSample] = useState(0), preview = useRef<HTMLDivElement>(null);
  useSurfaceMotion(preview, sample, 'success');
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  return <section className="settings-section motion-settings" aria-labelledby="motion-settings-title">
    <SectionTitle title={t("Анимации и нажатия")} />
    <div className="setting-row"><div><h3 id="motion-settings-title">{t("Характер движения")}</h3><p>{t("Один стиль для страниц, карточек, меню и результатов. Фон выбирается отдельно. Движение не мешает вводу кода; системное уменьшение движения имеет приоритет.")}</p></div><button className="toggle" role="switch" aria-label={t("Анимации интерфейса")} aria-checked={value.motion} onClick={() => update({ motion: !value.motion })}><span /></button></div>
    <div className="motion-style-options" role="group" aria-label={t("Стиль анимаций")}>
      {(Object.entries(motionStyles) as [MotionStyle, typeof motionStyles.smooth][]).map(([id, style]) => <button type="button" key={id} className="motion-style-option" data-style={id} aria-label={t("Анимации: ") + style.title + '. ' + style.description} aria-pressed={value.motion && value.motionStyle === id} onClick={() => { update({ motion: true, motionStyle: id }); setSample(previous => previous + 1); }}>
        <span className="motion-style-art" aria-hidden="true"><i /><i /><i /><b /></span><span className="motion-style-title"><strong>{style.title}</strong>{value.motion && value.motionStyle === id && <Check size={16} />}</span><span className="motion-style-description">{style.description}</span>
      </button>)}
      <button type="button" className="motion-style-option" data-style="none" aria-label={t("Анимации: Без анимаций. Мгновенные переходы и неподвижный фон.")} aria-pressed={!value.motion} onClick={() => update({ motion: false })}><span className="motion-style-art motion-style-off" aria-hidden="true"><Pause size={28} /></span><span className="motion-style-title"><strong>{t("Без анимаций")}</strong>{!value.motion && <Check size={16} />}</span><span className="motion-style-description">{t("Мгновенные переходы и неподвижный фон.")}</span></button>
    </div>
    <div className="motion-controls">
      <label className="appearance-select">{t("Выразительность анимаций")}<Select label={t("Выразительность анимаций")} disabled={!value.motion} value={value.motionLevel} onChange={motionLevel => update({ motionLevel: motionLevel as MotionLevel })} options={[{ value: 'minimal', label: t("Минимально") }, { value: 'standard', label: t("Стандартно") }, { value: 'rich', label: t("Выразительно") }]} /></label>
      <label className="appearance-select">{t("Скорость анимаций")}<Select label={t("Скорость анимаций")} disabled={!value.motion} value={value.motionSpeed} onChange={motionSpeed => update({ motionSpeed: motionSpeed as MotionSpeed })} options={[{ value: 'slow', label: t("Неспешно") }, { value: 'normal', label: t("Обычно") }, { value: 'fast', label: t("Быстро") }]} /></label>
    </div>
    <Button variant="secondary" onClick={() => setSample(previous => previous + 1)}><Sparkles size={16} />{t("Предпросмотр анимаций")}</Button>
    <div ref={preview} key={sample} className="motion-sample" aria-label={t("Пример анимации")}><CircleCheck size={28} /><div><strong>{value.motion ? t("Так выглядит завершение") : t("Спокойный режим")}</strong><p>{t("Это только пример, учебный прогресс не меняется.")}</p><span className="motion-sample-track"><span /></span></div></div>
    <p className="settings-small-print">{t("В минимальном режиме остаётся короткое проявление без смещений. Анимации запускаются при действии или появлении элемента и не повторяются во время чтения.")}</p>
  </section>;
}
