import { BookOpen, Cpu, PanelsTopLeft, Shapes } from 'lucide-react';
import type { LearningInterest } from '../domain/preferences';
import { LanguageIcon } from './LanguageIcon';

export function InterestIcon({ interest }: { interest: LearningInterest }) {
  if ((interest.kind === 'course' && interest.courseId === 'cs-foundations') ||
      (interest.kind === 'direction' && interest.directionId === 'computer-science')) return <Cpu size={24} strokeWidth={1.75} />;
  return interest.kind === 'language' ? <LanguageIcon languageId={interest.languageId} />
    : interest.kind === 'direction' ? <BookOpen size={25} /> : interest.kind === 'course' ? <PanelsTopLeft size={25} /> : <Shapes size={25} />;
}
