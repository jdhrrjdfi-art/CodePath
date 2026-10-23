import { t } from "../i18n/locale";
import { isAndroidPreview } from '../platform/environment';
import { InterfaceLanguageSettings } from '../components/InterfaceLanguageSettings';
import { ArrowUpRight, CodeXml, Download, ShieldCheck, Sparkles } from 'lucide-react';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { LearningPreferencesSettings } from '../components/LearningPreferencesSettings';
import { useLearning } from '../state/learning-context';
import { ResetData } from '../components/ResetData';
import { AiConsentControl } from '../components/TutorPanel';
import { Button, SectionTitle } from '../components/ui';
import { downloadJson } from '../components/Workspace';

export function Settings({ initialSetup = false }: { initialSetup?: boolean }) {
  const { profile } = useLearning();
  return <div className="settings-page animate-in"><div className="page-intro"><p className="eyebrow">{t("ПУСТЬ ВАМ БУДЕТ УДОБНО")}</p><h1>{t("Ваше пространство")}</h1><p>{t("Небольшие настройки для большой концентрации.")}</p></div>{!initialSetup && <LearningPreferencesSettings />}<AppearanceSettings /><section className="settings-section"><SectionTitle title={t("Твой редактор")} /><p>{t("Размер, шрифт и интервал меняются рядом с кодом: открой «Шрифт и вид» в любой песочнице или практике. Там сразу виден настоящий пример.")}</p><a className="button button-primary editor-playground-link" href="#/playground"><CodeXml size={19} aria-hidden="true" />{t("Открыть песочницу")}<ArrowUpRight size={18} aria-hidden="true" /></a></section><InterfaceLanguageSettings /><section className="settings-section"><SectionTitle title={t("Данные и приватность")} /><div className="privacy-note"><ShieldCheck size={23} /><p>{t("Ваши файлы, настройки и история хранятся локально в IndexedDB этого браузера. Аккаунт не нужен. Очистка данных сайта удалит прогресс. Для обычного обучения лучше использовать одну вкладку. Во время полного сброса остальные вкладки приостановят запись.")}</p></div>{!isAndroidPreview() && (<Button variant="secondary" onClick={() => downloadJson('codepath-progress.json', profile)}><Download size={16} />{t("Скачать историю и настройки")}</Button>)}<p className="settings-small-print">{isAndroidPreview() ? t("Тестовая APK сохраняет код и прогресс только на этом устройстве. Экспорт файлов, импорт и встроенный Android-ИИ ещё недоступны. Данные с ПК автоматически не переносятся.") : t("Этот экспорт содержит только профиль, историю и настройки, но не все черновики. Код можно скачать отдельно из редактора. Импорт не реализован: экспорт не восстановит приложение после сброса.")}</p><ResetData /></section><section className="planned-feature"><Sparkles size={23} /><div><span className="eyebrow">{t("ПОДКЛЮЧАЕТСЯ ОТДЕЛЬНО")}</span><h3>{t("Внешний ИИ-наставник")}</h3><p>{t("Внешний наставник подключается отдельно через сервер. Без него работают обычные проверки и локальные подсказки. Код отправляется только после отдельного выбора в форме запроса.")}</p><AiConsentControl /></div></section></div>;
}
