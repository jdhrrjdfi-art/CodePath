import { t } from "../i18n/locale";
import { languageGroups, groupLanguages } from '../content/language-groups';
import { LanguageIcon } from './LanguageIcon';
import { ArrowUpRight, Check } from 'lucide-react';

export function LanguageGroupChoices({ onChoose, selectedLanguageIds = [], selectedGroupId }: { onChoose: (groupId: string) => void; selectedLanguageIds?: string[]; selectedGroupId?: string }) {
  return <div className="language-group-grid">{languageGroups.map(group => {
    const members = groupLanguages(group.id);
    const selected = members.filter(member => selectedLanguageIds.includes(member.language.id)).length;
    return <button type="button" data-motion-item className="language-group-card" key={group.id} onClick={() => onChoose(group.id)} aria-pressed={selectedGroupId === undefined ? undefined : selectedGroupId === group.id} aria-label={t("Группа: ") + group.title}>
      <span className="language-group-indicator" aria-hidden="true">{selectedGroupId === group.id ? <Check size={17} /> : <ArrowUpRight size={17} />}</span>
      <span className="language-group-icons" aria-hidden="true">{members.slice(0, 4).map(member => <LanguageIcon key={member.language.id} languageId={member.language.id} />)}</span>
      <strong>{group.title}</strong><span>{group.description}</span>
      <small>{members.length}{t(" языков · ")}{members.filter(member => member.courses.length).length}{t(" с готовой основой")}{selected ? t(" · выбрано: ") + selected : ''}</small>
    </button>;
  })}</div>;
}
