import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, FileCode2, RotateCcw, Trophy } from 'lucide-react';
import { currentInterfaceLanguage, t } from '../i18n/locale';
import { useSurfaceMotion } from '../appearance/motion';

function CodeExample() {
  return <div className="sample-code">
    <div className="sample-file"><FileCode2 size={16} />main.py<span>Python</span></div>
    <code dir="ltr"><span>1</span><b>print</b>(<em>6</em> * <em>7</em>)</code>
    <div className="sample-output"><ChevronRight size={17} /><samp>42</samp>
      <strong><Check size={16} strokeWidth={2.6}/>{t('Готово')}</strong>
    </div>
  </div>;
}

function PathExample() {
  return <div className="sample-path">
    <div className="sample-steps" aria-hidden="true">
      <span><Check size={18}/></span><i/><span><Check size={18}/></span><i/>
      <span><Check size={18}/></span><i/><span><Trophy size={19}/></span>
    </div>
    <div className="sample-milestone"><strong>{t('Прогресс')}</strong><span>3 / 4</span></div>
    <div className="motion-sample-track"><span /></div>
  </div>;
}

// The two illustrations share a horizon. The wipe stays inside the sample.
function Landscape({ night }: { night: boolean }) {
  return <svg className={night ? 'sample-night' : 'sample-day'} viewBox="0 0 320 156" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path fill={night ? '#131b3c' : '#99d5ff'} d="M0 0H320V156H0z"/>
    {night ? <>
      <path fill="#ffefbe" d="M241 21a20 20 0 1 0 20 28 22 22 0 0 1-20-28"/>
      <path fill="#e4eaff" d="M93 16l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5zM188 33l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>
      {[[29,37],[52,19],[77,48],[123,40],[143,13],[166,28],[210,19],[224,59],[278,16],[292,47]].map(([x,y])=><circle key={x} cx={x} cy={y} r="1.25" fill="#c4d4ff"/>)}
    </> : <>
      <circle cx="243" cy="42" r="29" fill="#fff4bf" opacity=".38"/><circle cx="243" cy="42" r="20" fill="#ffeb98"/>
      <path fill="#f7fbff" d="M35 44a9 9 0 0 1 10-9 15 15 0 0 1 29-2 11 11 0 0 1 14 11zm98-16a7 7 0 0 1 8-7 11 11 0 0 1 21 1 8 8 0 0 1 10 6z"/>
    </>}
    <path fill={night?'#424885':'#719fda'} d="M0 101 57 68 81 82 137 39 207 90 264 62 320 89V156H0Z"/>
    <path fill={night?'#a5aff6':'#edf8ff'} d="m104 64 33-25 35 25-24-8-8 5-9-9-10 10-4-4z"/>
    <path fill={night?'#292f64':'#377ca0'} d="M0 72Q55 64 142 113L267 87 320 103V156H0Z"/>
    <path fill={night?'#111630':'#175469'} d="M0 106Q95 144 193 111T320 80V156H0Z"/>
    <path fill={night?'#7488e2':'#80dedc'} d="M140 111q47 5 17 12t35 33h-54q-30-24 12-34t-10-11"/>
    <path fill={night?'#10152a':'#114652'} d="m38 126 13-22h-7l12-24 12 24h-7l13 22zm29 5 10-18h-5l10-20 10 20h-5l10 18zm190-24 11-21h-6l12-23 12 23h-6l11 21z"/>
  </svg>;
}

export function MotionPreview({ revision }: { revision: number }) {
  const [scene,setScene] = useState(0);
  const [play,setPlay] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const sample = useRef<HTMLDivElement>(null);
  const run = revision + ':' + play;
  useSurfaceMotion(sample,run,scene === 1 ? 'lesson' : 'success',play > 0 || revision > 0);
  useEffect(() => {
    if (!host.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries=>{
      if (entries.some(e=>e.isIntersecting)) {
        observer.disconnect();
        setPlay(count=>count || 1);
      }
    },{threshold:.5});
    observer.observe(host.current);
    return ()=>observer.disconnect();
  },[]);
  const replay = () => setPlay(n=>n+1);
  const titles = [t('Код'),t('Путь'),currentInterfaceLanguage() === 'en' ? 'Theme' : 'Тема'];
  return <div className="motion-demo" ref={host}>
    <button type="button" className="sample-replay" onClick={replay}>
      {t('Предпросмотр анимаций')}<RotateCcw size={18} aria-hidden="true"/>
    </button>
    <div className="sample-options" role="group" aria-label={t('Пример анимации')}>
      {titles.map((name,index)=><button type="button" key={index} aria-pressed={scene===index}
        onClick={()=>{setScene(index);replay();}}>{name}</button>)}
    </div>
    <div className="motion-sample motion-preview" ref={sample} key={run} data-scene={scene} data-playing={play>0 || revision>0}>
      {scene === 0 ? <CodeExample/> : scene === 1 ? <PathExample/> :
        <div className="sample-landscape" role="img" aria-label={t('Смена дня и ночи')}><Landscape night={false}/><Landscape night/></div>}
    </div>
  </div>;
}
