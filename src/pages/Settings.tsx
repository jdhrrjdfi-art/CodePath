import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useEffect } from 'react';
import { AndroidUpdateSettings } from '../components/AndroidUpdateControls';
import { ShieldCheck } from 'lucide-react';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { AiSettings } from '../components/AiSettings';
import { ResetData } from '../components/ResetData';
import { Select } from '../components/Select';
import { SectionTitle } from '../components/ui';
import { ProfileTransferControls } from '../components/ProfileTransferControls';
import { isAndroidPreview } from '../platform/environment';
import { androidVersionName, displayName, version } from '../../package.json';
import { useLearning } from '../state/learning-context';

export function Settings(_: { initialSetup?: boolean }) {
  const { profile, updateSettings } = useLearning();
  const android = isAndroidPreview();
  const aboutTitle = android ? t("О приложении") : t("О сайте");
  useEffect(()=>{
    let first=0,second=0,release:undefined|(()=>void);
    const move=()=>{
      const section=new URLSearchParams(window.location.hash.split('?')[1]??'').get('section');
      const target=section==='ai'?'ai-settings':section==='learning'||section==='forecast'?'preferences-settings':
        section && ['custom-accent','custom-background','fonts','motion','study-style','lesson-length'].includes(section)?'settings-'+section:null;
      if(!target)return;
      cancelAnimationFrame(first);cancelAnimationFrame(second);release?.();
      first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{release=revealNavigationTarget(document.getElementById(target),{pageTop:!target.startsWith('settings-')});});});
    };
    const repeat=(event:MouseEvent)=>{const anchor=(event.target as Element)?.closest<HTMLAnchorElement>('a[href]');if(anchor&&anchor.hash===window.location.hash)move();};
    move();window.addEventListener('hashchange',move);document.addEventListener('click',repeat);
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);release?.();window.removeEventListener('hashchange',move);document.removeEventListener('click',repeat);};
  },[]);
  useEffect(()=>{
    const explored=profile.settings.exploredFeatures??[];
    if(!explored.includes('appearance-settings'))updateSettings({exploredFeatures:[...explored,'appearance-settings']});
  },[profile.settings.exploredFeatures,updateSettings]);
  return <div className="settings-page animate-in">
    <div className="page-intro"><h1><AnimatedTitle text={t("Ваше пространство")} /></h1></div>
    <AiSettings />
    <section className="settings-section" id="settings-study-style">
      <SectionTitle title={t('Как объяснять материал')} />
      <Select label={t('Как объяснять материал')} value={profile.settings.studyStyle??'auto'}
        options={[{value:'auto',label:t('По результатам занятий')},{value:'step-by-step',label:t('Пошаговые объяснения')},
          {value:'examples',label:t('Больше примеров')},{value:'concise',label:t('Краткие объяснения')}]}
        onChange={value=>updateSettings({studyStyle:value as NonNullable<typeof profile.settings.studyStyle>})}/>
    </section>
    <section className="settings-section" id="settings-lesson-length">
      <SectionTitle title={t('Время на одно занятие')} />
      <Select label={t('Время на одно занятие')} value={String(profile.settings.lessonMinutes??0)}
        options={[{value:'0',label:t('По результатам занятий')},...[5,15,30].map(n=>({value:String(n),label:n+' '+t('мин')}))]}
        onChange={value=>updateSettings({lessonMinutes:Number(value) as 0|5|15|30})}/>
    </section>
    <AppearanceSettings />
    <section className="settings-section">
      <SectionTitle title={t("Данные и приватность")} />
      <div className="privacy-note"><ShieldCheck size={23} /><p>{t("Без аккаунта данные хранятся на устройстве")}</p></div>
      <details className="privacy-details"><summary>{t('Подробнее о данных')}</summary><p>{t("После входа история, настройки и сохранённые проекты с кодом синхронизируются с аккаунтом")}</p><p>{t("Сброс данных на устройстве не удаляет облачную копию аккаунта")}</p><p>{t('Файл переносит профиль обучения, но не выполняет вход в аккаунт - черновики редактора сохраняются отдельно')}</p><a href="https://cpdth.pages.dev/privacy/" target="_blank" rel="noopener noreferrer">{t("Как используются данные и сторонние сервисы")}</a></details>
      <ProfileTransferControls />
      <ResetData />
    </section>
    <section className="settings-section app-about" aria-label={aboutTitle}>
      <SectionTitle title={aboutTitle} />
      <p className="app-about-version">{displayName} · {android ? androidVersionName : version}</p>
    </section>
    {android && <AndroidUpdateSettings />}
  </div>;
}
