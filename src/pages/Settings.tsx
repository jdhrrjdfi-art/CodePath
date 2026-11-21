import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useEffect } from 'react';
import { AndroidUpdateSettings } from '../components/AndroidUpdateControls';
import { InterfaceLanguageSettings } from '../components/InterfaceLanguageSettings';
import { ShieldCheck } from 'lucide-react';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { LearningPreferencesSettings } from '../components/LearningPreferencesSettings';
import { AiSettings } from '../components/AiSettings';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { ResetData } from '../components/ResetData';
import { SectionTitle } from '../components/ui';
import { ProfileTransferControls } from '../components/ProfileTransferControls';
import { isAndroidPreview } from '../platform/environment';
import { androidVersionName, displayName } from '../../package.json';

export function Settings({ initialSetup = false }: { initialSetup?: boolean }) {
  const android = isAndroidPreview();
  const aboutTitle = android ? t("О приложении") : t("О сайте");
  useEffect(()=>{
    let first=0,second=0,release:undefined|(()=>void);
    const move=()=>{
      const section=new URLSearchParams(window.location.hash.split('?')[1]??'').get('section');
      if(!['forecast','ai','learning'].includes(section??''))return;
      cancelAnimationFrame(first);cancelAnimationFrame(second);release?.();
      first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{release=revealNavigationTarget(document.getElementById(section==='ai'?'ai-settings':'preferences-settings'),{pageTop:true});});});
    };
    const repeat=(event:MouseEvent)=>{const anchor=(event.target as Element)?.closest<HTMLAnchorElement>('a[href]');if(anchor&&anchor.hash===window.location.hash)move();};
    move();window.addEventListener('hashchange',move);document.addEventListener('click',repeat);
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);release?.();window.removeEventListener('hashchange',move);document.removeEventListener('click',repeat);};
  },[]);
  return <div className="settings-page animate-in">
    <div className="page-intro"><h1><AnimatedTitle text={t("Ваше пространство")} /></h1></div>
    <section className="settings-account" aria-label={t('Аккаунт')}>
      <GoogleAccountPanel />
      <GoogleAccountPanel profileAccess onlySignedIn />
      {new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("signin") === "github-error" && <p role="alert">{t("Не удалось войти через GitHub. Попробуй ещё раз")}</p>}
    </section>
    {!initialSetup && <LearningPreferencesSettings />}
    <AiSettings />
    <AppearanceSettings />
    <InterfaceLanguageSettings />
    <section className="settings-section">
      <SectionTitle title={t("Данные и приватность")} />
      <div className="privacy-note"><ShieldCheck size={23} /><p>{t("Без аккаунта данные хранятся на устройстве")}</p></div>
      <ProfileTransferControls />
      <ResetData />
    </section>
    <section className="settings-section app-about" aria-label={aboutTitle}>
      <SectionTitle title={aboutTitle} />
      <p>{displayName}</p><p>{android ? androidVersionName : t("Сайт в разработке")}</p>
      {android && <AndroidUpdateSettings />}
    </section>
  </div>;
}
