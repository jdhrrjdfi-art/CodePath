import { t } from "../i18n/locale";
import { ArrowRight } from 'lucide-react';
import { LanguageGroups } from '../components/LanguageGroups';
import { GuidedProgramList } from '../components/GuidedLearning';

export function Course() {
  return <div className="course-page">
    <GuidedProgramList />
    <section className="dynamic-entry"><div><p className="eyebrow">{t('СВОЙ ИНТЕРФЕЙС')}</p><h2>{t('Мастерская учебных экранов')}</h2><p>{t('Собирай экраны, исследуй выполнение кода и создавай интерактивные мини-приложения.')}</p></div><a className="button button-secondary" href="#/screens">{t('Открыть мастерскую')}<ArrowRight size={16} /></a></section>
    <section className="dynamic-entry"><div><p className="eyebrow">{t("ПОД ТВОЮ ЦЕЛЬ")}</p><h2>{t("Персональная программа с ИИ")}</h2><p>{t("Любая тема и вложенные специализации. Генерация требует настоящей модели; проверяемая практика доступна не для всех тем.")}</p></div><a className="button button-secondary" href="#/studio">{t("Собрать программу")}<ArrowRight size={16} /></a></section>
    <div className="page-intro">
      <p className="eyebrow">{t("ВАШ ПУТЬ В КОД")}</p>
      <h1>{t("С чего начнём")}<span className="accent">?</span></h1>
      <p>{t("Выбери сферу и язык. Основы информатики — общая основа, дополнительные курсы уже относятся к своим группам.")}</p>
    </div>
    <LanguageGroups />
  </div>;
}
