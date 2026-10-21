import { useLearning } from '../state/learning-context';

export function DynamicKnowledge() {
  const { profile } = useLearning();
  const programs = Object.values(profile.dynamicLearning?.programs ?? {}).filter(program => program.accepted);
  if (!programs.length) return null;
  return <section className="settings-section" aria-label="Результаты персональных программ"><h2>Персональные программы</h2><p>Каждая принятая версия учитывается отдельно. Вопрос понимания — не доказательство навыка; практический результат означает прохождение конкретных тестов.</p>
    {programs.map(program => {
      const progress = Object.values(program.progress);
      const attempted = progress.filter(item => item.attempts.length > 0).length;
      const passed = progress.filter(item => item.attempts.some(attempt => attempt.check.passed)).length;
      const independent = progress.filter(item => item.attempts.some(attempt => attempt.check.passed && !attempt.assisted)).length;
      return <article key={program.id}><h3>{program.accepted!.curriculum.title} · {program.request.subject.title}</h3>
        <p>Тем с пройденным вопросом: {progress.filter(item => item.quizPassedAt).length} из {program.accepted!.curriculum.nodes.length}. Тем с практическими попытками: {attempted}; с успешной проверкой: {passed}; без подсказок: {independent}.</p>
        <p>Источник: сохранённые ответы и реальные Python-проверки этой версии. Повторные успешные попытки одной темы не увеличивают число тем. Просмотр решения и подсказок отмечается отдельно.</p>
        <a className="subtle-link" href={'#/studio/' + program.id}>Открыть эту версию программы</a>
      </article>;
    })}
  </section>;
}
