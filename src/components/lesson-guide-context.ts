import { createContext, useContext } from 'react';

export const LessonGuideContext = createContext<{ open: boolean; close: (status: 'completed' | 'skipped') => void } | null>(null);
export const useLessonGuide = () => useContext(LessonGuideContext);
