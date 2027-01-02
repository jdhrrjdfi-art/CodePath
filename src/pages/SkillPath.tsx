import {revealNavigationTarget} from '../appearance/navigation-target';
import {LearningPreferencesSettings} from '../components/LearningPreferencesSettings';
import { t } from "../i18n/locale";
import { prepareSound, playSound } from '../audio/interface-sounds';
import { appearanceSettings } from '../appearance/settings';
import { useRef, useState } from 'react';
import { languages } from '../content/catalog';
import { chosenLanguageIds, languageSkills, localRecommendations, skillReady } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import type { Skill } from '../domain/skills';
import { LanguageGoal } from '../components/LanguageGoal';
import { TutorPanel } from '../components/TutorPanel';
import { Button } from '../components/ui';

export function SkillPath({ languageId }: { languageId: string }) {
  const { profile, updateLanguage } = useLearning();
  const tree = useRef<HTMLElement>(null);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [suggestion, setSuggestion] = useState<'recommend' | 'map-goal' | undefined>();
  if (!chosenLanguageIds(profile).includes(languageId)) return <div className="course-page"><h1>{t("Выбери язык сам")}</h1><p>{t("Этот язык не добавлен в твои интересы. История не удалена.")}</p><LearningPreferencesSettings label="Изменить предпочтения"/></div>;
  const path = profile.languageLearning?.[languageId]?.path;
  const available = languageSkills(languageId);
  function choose(skill: Skill) {
    void prepareSound(appearanceSettings(profile.settings.appearance).sounds).then(ready => { if (ready) playSound('skill'); });
    updateLanguage(languageId, { path: { skillIds: [...new Set([...(path?.skillIds ?? []), skill.id])], currentSkillId: skill.id } });
    window.location.hash = '/learn/' + skill.lessonId;
  }
  return <div className="course-page skill-path"><header className="page-intro"><p className="eyebrow">{t("МАРШРУТ ВНУТРИ ЯЗЫКА")}</p><h1>{languages.find(language => language.id === languageId)?.title ?? languageId}{t(": чему учиться дальше?")}</h1><p>{t("Выбирай конкретный навык. Ветку можно сменить в любое время: код и пройденные шаги останутся.")}</p></header>
    <LanguageGoal key={languageId} languageId={languageId} />
    <div className="skill-actions"><a className="button button-secondary" href={'#/program/' + languageId}>{t("Моя программа")}</a><Button variant="secondary" onClick={() => revealNavigationTarget(tree.current)}>{t("Выбрать самому")}</Button><Button variant="secondary" onClick={() => { setShowRecommendations(!showRecommendations); setSuggestion('recommend'); }}>{t("Посоветуй, что дальше")}</Button><a className="button button-secondary" href="#tutor-question" onClick={event => { event.preventDefault(); setSuggestion('map-goal'); document.getElementById('tutor-question')?.scrollIntoView({block:'start'}); }}>{t("Хочу научиться…")}</a><a className="subtle-link" href="#/knowledge">{t("Мои знания")}</a></div>
    {showRecommendations && <section aria-label={t("Локальные рекомендации")}><h2>{t("По фактическим завершениям · без ИИ")}</h2>{localRecommendations(profile,languageId).map(item => <p key={item.skillId}><strong>{available.find(skill => skill.id === item.skillId)?.title}</strong>: {item.reason}</p>)}{!localRecommendations(profile,languageId).length && <p>{t("Все доступные сейчас уроки завершены. Можно повторить любой; новые темы готовятся.")}</p>}</section>}
    <section ref={tree} className="skill-tree" aria-label={t("Дерево навыков")}>{!available.length && <p>{t("Уроки этого языка готовятся. Другой язык не будет добавлен вместо него.")}</p>}{available.map(skill => <article className="skill-node" key={skill.id} aria-label={skill.title}>
      <p className="eyebrow">{skill.availability !== 'verified' ? t("В ПОДГОТОВКЕ") : profile.completed[skill.lessonId!] ? t("УРОК ЗАВЕРШЁН") : skillReady(profile,skill) ? t("МОЖНО НАЧАТЬ") : t("НУЖНА ПОДГОТОВКА")}</p>
      <h2>{skill.title}</h2><p>{skill.description}</p>
      {skill.prerequisites.length > 0 && <p>{t("Опирается на: ")}{skill.prerequisites.map(dependency => available.find(parent => parent.id === dependency.skillId)?.title).join(', ')}.</p>}
      {path?.currentSkillId === skill.id && <p>{t("Твой текущий выбор")}</p>}
      {skillReady(profile,skill) && <Button variant="secondary" onClick={() => choose(skill)}>{profile.completed[skill.lessonId!] ? t("Повторить навык") : t("Выбрать навык")}</Button>}
    </article>)}</section>
    <div id="tutor-question"><TutorPanel key={languageId} languageId={languageId} suggestion={suggestion} /></div>
    <a className="subtle-link" href="#/learn">{t("Весь каталог")}</a>
  </div>;
}
