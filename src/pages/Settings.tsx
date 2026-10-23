import { useEffect, useRef, useState } from 'react';
import { isAndroidPreview } from '../platform/environment';
import { Download, ShieldCheck, Sparkles } from 'lucide-react';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { LearningPreferencesSettings } from '../components/LearningPreferencesSettings';
import { useLearning } from '../state/learning-context';
import { ResetData } from '../components/ResetData';
import { AiConsentControl } from '../components/TutorPanel';
import { AiConnection } from '../components/AiConnection';
import { watchTutorStatus } from '../ai/client';
import type { TutorStatus } from '../ai/contracts';
import { Button, SectionTitle } from '../components/ui';
import { downloadJson } from '../components/Workspace';

export function Settings() {
  const { profile } = useLearning();
  const [aiStatus, setAiStatus] = useState<TutorStatus>({ available: false, session: null });
  const statusRequest = useRef<AbortController | null>(null);
  const refreshAiStatus = () => {
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    void watchTutorStatus(setAiStatus, controller.signal).catch(() => {
      if (!controller.signal.aborted) setAiStatus({ available: false, session: null, state: 'server-unavailable' });
    });
  };
  useEffect(() => { if (!isAndroidPreview()) refreshAiStatus(); return () => statusRequest.current?.abort(); }, []);
  return <div className="settings-page animate-in"><div className="page-intro"><p className="eyebrow">ПУСТЬ ВАМ БУДЕТ УДОБНО</p><h1>Ваше пространство<span className="accent">.</span></h1><p>Небольшие настройки для большой концентрации.</p></div><LearningPreferencesSettings /><AppearanceSettings /><section className="settings-section"><SectionTitle title="Твой редактор" /><p>Размер, шрифт и интервал меняются рядом с кодом: открой «Шрифт и вид» в любой песочнице или практике. Там сразу виден настоящий пример.</p><a className="subtle-link" href="#/playground">Открыть песочницу</a></section><section className="settings-section"><SectionTitle title="Обучение" /><div className="setting-row"><div><h3>Язык интерфейса</h3><p>Русский. Другие языки — в следующих версиях.</p></div><span className="muted">RU</span></div></section><section className="settings-section"><SectionTitle title="Данные и приватность" /><div className="privacy-note"><ShieldCheck size={23} /><p>Ваши файлы, настройки и история хранятся локально в IndexedDB этого браузера. Аккаунт не нужен. Очистка данных сайта удалит прогресс. Для обычного обучения лучше использовать одну вкладку. Во время полного сброса остальные вкладки приостановят запись.</p></div>{!isAndroidPreview() && (<Button variant="secondary" onClick={() => downloadJson('codepath-progress.json', profile)}><Download size={16} />Скачать историю и настройки</Button>)}<p className="settings-small-print">{isAndroidPreview() ? 'Тестовая APK сохраняет код и прогресс только на этом устройстве. Экспорт файлов, импорт и встроенный Android-ИИ ещё недоступны. Данные с ПК автоматически не переносятся.' : "Этот экспорт содержит только профиль, историю и настройки, но не все черновики. Код можно скачать отдельно из редактора. Импорт не реализован: экспорт не восстановит приложение после сброса."}</p><ResetData /></section><section className="planned-feature"><Sparkles size={23} /><div><span className="eyebrow">ПО ЖЕЛАНИЮ</span><h3>ИИ-наставник</h3><p>На компьютере может работать встроенная локальная модель или выбранный API через сервер CodePath. Без ИИ работают обычные проверки и локальные подсказки. Код отправляется модели только после отдельного выбора в форме запроса.</p>{!isAndroidPreview() && <AiConnection status={aiStatus} refresh={refreshAiStatus} />}<AiConsentControl /></div></section></div>;
}
