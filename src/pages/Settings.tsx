import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useEffect } from 'react';
import { AndroidUpdateSettings } from '../components/AndroidUpdateControls';
import { ShieldCheck } from 'lucide-react';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { AiSettings } from '../components/AiSettings';
import { ResetData } from '../components/ResetData';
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
        section && ['custom-accent','custom-background','fonts','motion'].includes(section)?'settings-'+section:null;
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
