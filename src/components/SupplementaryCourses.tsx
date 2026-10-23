import { t } from "../i18n/locale";
import { BookOpen, ArrowUpRight } from 'lucide-react';
import { supplementaryForGroup } from '../content/supplementary-courses';
import { courseHref } from '../content/catalog';

export function SupplementaryCourses({ groupId, onboarding = false }: { groupId?: string; onboarding?: boolean }) {
  return <aside className="supplementary-courses" aria-label={t("Дополнительные курсы")}>
    <h3><BookOpen size={18} aria-hidden="true" />{t("Дополнительно к обучению")}</h3>
    <p>{t("Выбирать отдельно не нужно: общая основа — для всех, дополнение по сфере — внутри её группы.")}</p>
    <ul>{supplementaryForGroup(groupId).map(item => <li key={item.id}>
      <div><strong>{item.title}</strong><p>{item.description}</p></div>
      {item.available && item.course && !onboarding ? <a className="subtle-link" href={courseHref(item.course.id)}>{t("Открыть ")}{item.title}<ArrowUpRight size={15} /></a> : <span className="supplementary-status">{item.available ? t("Доступен в этой группе") : t("В разработке")}</span>}
    </li>)}</ul>
  </aside>;
}
