export interface TheoryStep {
  id: string;
  title: string;
  paragraphs: string[];
  code?: string;
  example?: { label: string; html: string }[];
}

export interface LessonFlowDefinition {
  lessonId: string;
  version: number;
  editorKind?: 'web' | 'python';
  introduction?: string;
  reviewLabel?: string;
  steps: TheoryStep[];
  question: {
    prompt: string;
    code: string;
    options: { id: string; text: string; explanation: string }[];
    correctOptionId: string;
  };
}

export interface LessonLearningProgress {
  contentVersion: number;
  completedStepIds: string[];
  currentStepId: string;
  phase: 'theory' | 'understanding';
  lastAnswer?: string;
  understandingPassedAt?: string;
  practiceOpenedAt?: string;
  editorGuide?: { status: 'completed' | 'skipped'; at: string };
}

export type LessonLearningEvent =
  | { type: 'read'; stepId: string }
  | { type: 'visit'; stepId: string }
  | { type: 'answer'; optionId: string }
  | { type: 'practice' }
  | { type: 'guide'; status: 'completed' | 'skipped' };
