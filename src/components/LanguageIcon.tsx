import { Shapes } from 'lucide-react';
import { languages } from '../content/catalog';

export function LanguageIcon({ languageId }: { languageId: string }) {
  const language = languages.find(item => item.id === languageId);
  return language?.icon ? <img className="language-icon" src={'/language-icons/' + language.icon + '.svg'} width="30" height="30" alt="" aria-hidden="true" draggable={false} /> : <Shapes size={25} aria-hidden="true" />;
}
