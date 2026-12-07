import { useRef, useLayoutEffect } from 'react';
import { surfaceMotion } from '../appearance/motion';
import { t } from "../i18n/locale";
import { languageGroups } from '../content/language-groups';
import { AppWindow, Boxes, Cpu, Database, Gamepad2, Globe, Terminal } from 'lucide-react';
const icons = { web: Globe, ai: Database, apps: AppWindow, games: Gamepad2, graphics: Boxes, systems: Terminal, embedded: Cpu };

export function LanguageGroupChoices({ onChoose, selectedGroupId }: { onChoose: (groupId: string) => void; selectedLanguageIds?: string[]; selectedGroupId?: string }) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const animations = Array.from(grid.current?.children ?? []).map((card, index) => surfaceMotion(card, 'item', index * 35));
    return () => animations.forEach(stop => stop());
  }, []);
  return <div ref={grid} className="language-group-grid">{languageGroups.map(group => {
    const Icon = icons[group.id];
    return <button type="button" data-motion-item className="language-group-card" key={group.id} onClick={() => onChoose(group.id)} aria-pressed={selectedGroupId === undefined ? undefined : selectedGroupId === group.id} aria-label={t("Группа: ") + group.title}>
      <span className="language-group-icons" aria-hidden="true"><Icon size={24} strokeWidth={1.7} /></span>
      <strong>{group.title}</strong><span>{group.description}</span>
    </button>;
  })}</div>;
}
