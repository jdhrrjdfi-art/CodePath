import { t } from "../i18n/locale";
import { languageGroups, groupLanguages } from '../content/language-groups';
import { LanguageIcon } from './LanguageIcon';

export function LanguageGroupChoices({ onChoose, selectedGroupId }: { onChoose: (groupId: string) => void; selectedLanguageIds?: string[]; selectedGroupId?: string }) {
  return <div className="language-group-grid">{languageGroups.map(group => {
    const members = groupLanguages(group.id);
    return <button type="button" data-motion-item className="language-group-card" key={group.id} onClick={() => onChoose(group.id)} aria-pressed={selectedGroupId === undefined ? undefined : selectedGroupId === group.id} aria-label={t("Группа: ") + group.title}>
      <span className="language-group-icons" aria-hidden="true">{members.slice(0, 4).map(member => <LanguageIcon key={member.language.id} languageId={member.language.id} />)}</span>
      <strong>{group.title}</strong><span>{group.description}</span>
    </button>;
  })}</div>;
}
