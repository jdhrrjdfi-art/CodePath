import type { ModelLocation } from '../ai/contracts';
import type { LearningGoal } from './skills';

export interface ProgramStep {
  skillId: string;
  action: 'learn' | 'practice' | 'review' | 'diagnose';
  practiceCount: number;
  difficulty: 'intro' | 'basic' | 'transfer';
  reason: string;
  evidenceIds: string[];
}
export interface ProgramReference { languageId: string; revisionId: string; stepIndex: number }
export interface ProgramProposal {
  summary: string;
  explanationStyle: 'step-by-step' | 'examples' | 'concise';
  targetSkillId: string | null;
  steps: ProgramStep[];
}
export interface ProgramFact {
  skillId: string;
  independent: number;
  assisted: number;
  transfer: number;
  difficulties: number;
  theory: boolean;
  historical: boolean;
  evidenceIds: string[];
}
export interface ProgramSnapshot {
  startingPoint: 'zero' | 'evidence';
  signature: string;
  goal?: LearningGoal;
  facts: ProgramFact[];
  attempts: number;
  helpEvents: number;
}
export interface ProgramRevision {
  id: string;
  version: number;
  languageId: string;
  createdAt: string;
  providerKind: ModelLocation;
  proposal: ProgramProposal;
  snapshot: ProgramSnapshot;
}
export interface LearningProgramState {
  schemaVersion: 1;
  revisions: ProgramRevision[];
  activeId?: string;
  decisions: { revisionId: string; action: 'accepted' | 'declined'; at: string }[];
  startingPoint?: 'zero' | 'evidence';
  practiceByRevision?: Record<string, Record<string, { activeVariantId?: string }>>;
  editorGuide?: { status: 'completed' | 'skipped'; at: string };
}
