import { Shapes } from 'lucide-react';
import { languages } from '../content/catalog';

export function LanguageIcon({ languageId }: { languageId: string }) {
  if (languageId === 'html' || languageId === 'css') return <img className="language-icon" src={'/language-icons/' + (languageId === 'html' ? 'html5' : 'css3') + '.svg'} width="30" height="30" alt="" aria-hidden="true" draggable={false} />;
  const language = languages.find(item => item.id === languageId);
  return language?.icon ? <img className="language-icon" src={'/language-icons/' + language.icon + '.svg'} width="30" height="30" alt="" aria-hidden="true" draggable={false} /> : <Shapes size={25} aria-hidden="true" />;
}
