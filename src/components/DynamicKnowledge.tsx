import { t } from "../i18n/locale";
import { useLearning } from '../state/learning-context';
import { topicFacts } from '../learning/dynamic';

export function DynamicKnowledge() {
  const { profile } = useLearning();
  const programs = Object.values(profile.dynamicLearning?.programs ?? {}).filter(program => program.accepted);
  if (!programs.length) return null;
  return <section className="settings-section" aria-label={t("Результаты персональных программ")}><h2>{t("Персональные программы")}</h2><p>{t("Каждая принятая версия учитывается отдельно. Вопрос понимания — не доказательство навыка; практический результат означает прохождение конкретных тестов.")}</p>
    {programs.map(program => {
      const progress = Object.values(program.progress).map(topicFacts);
      const attempted = progress.filter(item => item.practice.length > 0).length;
      const passed = progress.filter(item => item.practice.some(attempt => attempt.passed)).length;
      const independent = progress.filter(item => item.practice.some(attempt => attempt.passed && !attempt.assisted)).length;
      return <article key={program.id}><h3>{program.accepted!.curriculum.title} · {program.request.subject.title}</h3>
        <p>{t("Тем с пройденным вопросом: ")}{progress.filter(item => item.understood).length}{t(" из ")}{program.accepted!.curriculum.nodes.length}{t(". Тем с практическими попытками: ")}{attempted}{t("; с успешной проверкой: ")}{passed}{t("; без подсказок: ")}{independent}{t(". Новых тем со всеми заданиями: ")}{progress.filter(item => item.completed).length}.</p>
        <p>{t("Источник: сохранённые ответы и реальные Python-проверки этой версии. Повторные успешные попытки одной темы не увеличивают число тем. Просмотр решения и подсказок отмечается отдельно.")}</p>
        <a className="subtle-link" href={'#/studio/' + program.id}>{t("Открыть эту версию программы")}</a>
      </article>;
    })}
  </section>;
}
