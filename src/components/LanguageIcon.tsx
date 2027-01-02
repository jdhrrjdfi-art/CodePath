import { Shapes } from 'lucide-react';
import { languages } from '../content/catalog';

// Complex SVG gradients can stall the first frame of the 20-tile picker.
// Draw them once at 3x while the learner is choosing a direction. Keep the
// SVG as the fallback for direct entry, slow loads and decoding errors.
const previews = new Map<string,string>();
export function prepareLanguageIcons() {
  let cancelled = false;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 90;
  const ink = canvas.getContext('2d',{willReadFrequently:true});
  if (!ink) return;
  for (const {icon} of languages) {
    if (!icon || previews.has(icon)) continue;
    const image = new Image(90,90);
    image.src = '/language-icons/' + icon + '.svg';
    void image.decode().then(() => {
      if (cancelled) return;
      ink.clearRect(0,0,90,90);
      ink.drawImage(image,0,0,90,90);
      previews.set(icon,canvas.toDataURL());
    }).catch(() => { /* Keep the original source. */ });
  }
  return () => { cancelled = true; };
}

export function LanguageIcon({ languageId }: { languageId: string }) {
  if (languageId === 'html' || languageId === 'css') return <img className="language-icon" src={'/language-icons/' + (languageId === 'html' ? 'html5' : 'css3') + '.svg'} width="30" height="30" alt="" aria-hidden="true" draggable={false} />;
  const language = languages.find(item => item.id === languageId);
  return language?.icon ? <img className="language-icon" src={previews.get(language.icon) ?? '/language-icons/' + language.icon + '.svg'} width="30" height="30" alt="" aria-hidden="true" draggable={false} /> : <Shapes size={25} aria-hidden="true" />;
}
