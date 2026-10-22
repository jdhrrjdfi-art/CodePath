import { ArrowRight } from 'lucide-react';
import { LanguageGroups } from '../components/LanguageGroups';
import { GuidedProgramList } from '../components/GuidedLearning';

export function Course() {
  return <div className="course-page">
    <GuidedProgramList />
    <section className="dynamic-entry"><div><p className="eyebrow">ПОД ТВОЮ ЦЕЛЬ</p><h2>Персональная программа с ИИ</h2><p>Любая тема и вложенные специализации. Генерация требует настоящей модели; проверяемая практика доступна не для всех тем.</p></div><a className="button button-secondary" href="#/studio">Собрать программу<ArrowRight size={16} /></a></section>
    <div className="page-intro">
      <p className="eyebrow">ВАШ ПУТЬ В КОД</p>
      <h1>С чего начнём<span className="accent">?</span></h1>
      <p>Выбери сферу и язык. Основы информатики — общая основа, дополнительные курсы уже относятся к своим группам.</p>
    </div>
    <LanguageGroups />
  </div>;
}
