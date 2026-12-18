import { t, type InterfaceLanguage } from '../i18n/locale';
import { lessonBlocks } from '../learning/lesson-presentation';
import { lessonInline } from '../learning/native-lesson';

export function LessonInline({text}:{text:string}) {
  return <>{lessonInline(text).map((part,index) => part.startsWith('\x60') && part.endsWith('\x60')
    ? <code key={index}>{part.slice(1,-1)}</code>
    : (part.startsWith('**') && part.endsWith('**') || part.startsWith('__') && part.endsWith('__')) && part.length > 4
      ? <strong key={index}>{part.slice(2,-2)}</strong>
      : part)}</>;
}
export function LessonText({ text, pairedOutput = false, inlineMarkup = false, sourceLanguage }: { text: string; pairedOutput?: boolean; inlineMarkup?: boolean; sourceLanguage?: InterfaceLanguage }) {
  return <span className="lesson-text">{lessonBlocks(text, pairedOutput).map((block, index) => block.kind === 'text'
    ? <span className="lesson-prose" key={index} lang={sourceLanguage}>{inlineMarkup ? <LessonInline text={block.text}/> : block.text}</span>
    : <span className={'lesson-snippet lesson-' + block.kind} key={index}>
      {(block.kind === 'output' || pairedOutput) && <span className="lesson-caption">{t(block.kind==='output'?'Ожидаемый вывод':'Код')}</span>}
      <span className="lesson-literal" lang={block.kind === 'output' ? sourceLanguage : undefined}>{block.text}</span>
    </span>)}</span>;
}
