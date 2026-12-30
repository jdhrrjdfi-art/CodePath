import { useId } from 'react';
import { Check, Hand, Pause } from 'lucide-react';
import { glassSettings } from '../appearance/glass';
import { motionStyles, type MotionStyle } from '../appearance/motion-presets';
import { appearanceSettings } from '../appearance/settings';
import { t } from '../i18n/locale';
import { useLearning } from '../state/learning-context';
import { LiquidSwitch } from './LiquidSwitch';
import { SegmentedControl } from './SegmentedControl';
import { SectionTitle } from './ui';

const styles: (MotionStyle | 'none')[] = ['smooth', 'spring', 'airy', 'none'];
const speeds = ['Медленно', 'Обычно', 'Быстро'];

export function MotionSettings() {
  const { profile, updateSettings } = useLearning();
  const value = appearanceSettings(profile.settings.appearance);
  const glass = glassSettings(value.glass);
  const hint = useId();
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  const active = value.motion ? value.motionStyle : 'none';
  return <section id="settings-motion" className="settings-section motion-settings" aria-labelledby="motion-settings-title">
    <SectionTitle title={t("Анимации и нажатия")} />
    <div className="setting-row">
      <h3 id="motion-settings-title">{t("Анимации интерфейса")}</h3>
      <LiquidSwitch label={t("Анимации интерфейса")} checked={value.motion} onChange={motion => update({ motion })} />
    </div>
    <p className="motion-system-note">{t('В системе включено уменьшение движения. Ваш выбор сохранится.')}</p>
    <div className="motion-style-options" role="group" aria-label={t("Стиль анимаций")}>
      {styles.map(id => {
        const title = id === 'none' ? t("Без анимаций") : motionStyles[id].title;
        return <button type="button" key={id} className="motion-style-option" data-style={id}
          aria-label={t("Анимации: ") + title} aria-pressed={active === id}
          onClick={() => update(id === 'none' ? { motion: false } : { motion: true, motionStyle: id })}>
          <span className="motion-style-art" key={active === id ? value.motionSpeed : 'idle'} aria-hidden="true">
            {id === 'none' ? <Pause size={26} /> : <><i /><i /><i /></>}
          </span>
          <span className="motion-style-title"><strong>{title}</strong></span>
          <span className="motion-style-check" aria-hidden="true"><Check size={13} strokeWidth={3.2} /></span>
        </button>;
      })}
    </div>
    <h3 className="motion-speed-title">{t('Скорость анимаций')}</h3>
    <SegmentedControl className="glass-speed" label={t('Скорость анимаций')} value={value.motionSpeed}>
      {(['slow', 'normal', 'fast'] as const).map((motionSpeed, i) => <button key={motionSpeed} type="button"
        aria-pressed={value.motionSpeed === motionSpeed} disabled={!value.motion} onClick={() => update({ motionSpeed })}>
        {t(speeds[i])}
      </button>)}
    </SegmentedControl>
    <div className="setting-row press-setting">
      <h3>{t('Упругое нажатие')}</h3>
      <LiquidSwitch label={t('Упругое нажатие')} describedBy={hint} disabled={!value.motion} checked={glass.press}
        onChange={press => update({ glass: { ...glass, press } })} />
    </div>
    <div className="press-example">
      <p id={hint}>{t('Кнопки и карточки слегка приподнимаются, тянутся за пальцем и пружинят обратно.')}</p>
      <button type="button" className="press-sample" disabled={!value.motion} aria-describedby={hint}>
        <Hand size={18} aria-hidden="true" />{value.motion && glass.press ? t('Нажми и потяни') : t('Обычное нажатие')}
      </button>
    </div>
  </section>;
}
