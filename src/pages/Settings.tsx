import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useEffect } from 'react';
import { isAndroidPreview } from '../platform/environment';
import { InterfaceLanguageSettings } from '../components/InterfaceLanguageSettings';
import { ArrowUpRight, CodeXml, ShieldCheck } from 'lucide-react';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { LearningPreferencesSettings } from '../components/LearningPreferencesSettings';
import { AiSettings } from '../components/AiSettings';
import { ResetData } from '../components/ResetData';
import { SectionTitle } from '../components/ui';
import { ProfileTransferControls } from '../components/ProfileTransferControls';

export function Settings({ initialSetup = false }: { initialSetup?: boolean }) {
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
  return <div className="settings-page animate-in"><div className="page-intro"><p className="eyebrow">{t("ПУСТЬ ВАМ БУДЕТ УДОБНО")}</p><h1>{t("Ваше пространство")}</h1><p>{t("Небольшие настройки для большой концентрации.")}</p></div>{!initialSetup && <LearningPreferencesSettings />}<AiSettings /><AppearanceSettings /><section className="settings-section"><SectionTitle title={t("Твой редактор")} /><p>{t("Размер, шрифт и интервал меняются рядом с кодом: открой «Шрифт и вид» в любой песочнице или практике. Там сразу виден настоящий пример.")}</p><a className="button button-primary editor-playground-link" href="#/playground"><CodeXml size={19} aria-hidden="true" />{t("Открыть песочницу")}<ArrowUpRight size={18} aria-hidden="true" /></a></section><InterfaceLanguageSettings /><section className="settings-section"><SectionTitle title={t("Данные и приватность")} /><div className="privacy-note"><ShieldCheck size={23} /><p>{t(isAndroidPreview()?"Тестовая APK сохраняет код и прогресс только на этом устройстве. Экспорт файлов, импорт и встроенный Android-ИИ ещё недоступны. Данные с ПК автоматически не переносятся.":"Без аккаунта данные хранятся на этом устройстве - их можно перенести файлом, а после входа настройки и прогресс сохраняются в аккаунте автоматически")}</p></div>{!isAndroidPreview() && <ProfileTransferControls />}<ResetData /></section></div>;
}
