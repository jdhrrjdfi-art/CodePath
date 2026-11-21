import type { CodeFiles } from './types';

export type ScreenBlockType = 'text' | 'editor' | 'console' | 'diagram' | 'tests' | 'quiz' | 'chart' | 'trace' | 'miniapp' | 'interface';
export interface ScreenBlock {
  id: string;
  type: ScreenBlockType;
  title: string;
  text: string;
  code: string;
  markup: string;
  style: string;
  items: string[];
  values: number[];
  target: string;
}
export interface ScreenSpec {
  version: 1;
  title: string;
  summary: string;
  layout: 'lesson' | 'dashboard' | 'focus';
  blocks: ScreenBlock[];
}
export interface ScreenFacts { checks: number; passed: number; failed: number; quizMatches: number }
export interface ScreenRevision { id: string; at: string; origin: 'prepared' | 'manual' | 'ai'; providerKind?: 'local' | 'cloud'; spec: ScreenSpec }
export interface LearningScreen { id: string; revisions: ScreenRevision[]; activeRevisionId: string; facts: ScreenFacts }
export interface ScreenLibrary { version: 1; revision: number; screens: LearningScreen[] }
export const miniappFiles = (block: ScreenBlock): CodeFiles => ({ html: block.markup, css: block.style, javascript: block.code });
