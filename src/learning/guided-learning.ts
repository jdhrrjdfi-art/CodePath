import { activityComparisonKey, validateGuidance } from '../content/dynamic-guidance.mjs';
import type { DynamicLearning, DynamicProgram, GuidanceDecision } from '../domain/dynamic';
import type { GenerationInput, GenerationTarget } from '../ai/generation-jobs';
import { dynamicMaterial, dynamicProgress, topicFacts } from './dynamic';
import { practicePace, studyFacts } from './dynamic-memory';

export function guidanceContext(program: DynamicProgram) {
  return { completedNodeIds: program.accepted?.curriculum.nodes.filter(node => topicFacts(dynamicProgress(program, node.id)).completed).map(node => node.id) ?? [],
    reinforcedNodeIds: program.guide?.decisions.filter(item => item.decision.kind === 'reinforce').map(item => item.sourceNodeId) ?? [] };
}
export function checkedDecision(program: DynamicProgram, nodeId: string, decision: GuidanceDecision): GuidanceDecision {
  return validateGuidance(decision, { learningRequest: program.request, curriculum: program.accepted?.curriculum, guidance: guidanceContext(program), node: program.accepted?.curriculum.nodes.find(node => node.id === nodeId) });
}
export function guidedWork(program: DynamicProgram, state: DynamicLearning, includeRequested = false): { key: string; input: GenerationInput; target: GenerationTarget } | null {
  const guide = program.guide;
  if (!guide?.enabled || guide.finishedAt || !program.accepted) return null;
  const nodeId = guide.currentNodeId;
  const node = program.accepted.curriculum.nodes.find(item => item.id === nodeId);
  if (!node) return null;
  const material = dynamicMaterial(state, program, nodeId);
  const next = material && topicFacts(dynamicProgress(program, nodeId)).completed;
  if (material && !next) return null;
  const key = (next ? 'next:' : 'material:') + nodeId;
  if (!includeRequested && guide.requested.includes(key)) return null;
  const recentMaterials = next ? [] : Object.values(program.materials)
    .filter(id => state.materials[id])
    .sort((a,b) => Date.parse(state.materials[a].createdAt) - Date.parse(state.materials[b].createdAt))
    .slice(-2).flatMap(id => {
    const content = state.materials[id]?.content;
    if (!content) return [];
    const activities = content.activitySet?.items.slice(0, 15) ?? [];
    return [{ title: content.title,
      examples: content.sections.flatMap(section => section.example ? [section.example.slice(0, 500)] : []).slice(0, 3),
      prompts: activities.map(item => item.prompt), activityKeys: activities.map(activityComparisonKey),
      explanations: content.sections.slice(0, 2).map(section => section.body.slice(0, 500)),
      ...(content.practice.kind === 'python-output-v1' ? { outputLines: content.practice.lines } : {}),
    }];
  });
  return { key, target: { kind: next ? 'guidance' : 'material', programId: program.id, nodeId, automatic: true }, input: {
    intent: next ? 'curriculum-next' : 'curriculum-material', request: program.request, curriculum: program.accepted.curriculum, nodeId,
    revisionNote: practicePace(program), lessonFormat: 'activities-v2', studyFacts: studyFacts({ ...program, personalization: { enabled: true, at: '' } }, state),
    ...(next ? { guidance: guidanceContext(program) } : { recentMaterials }),
  } };
}
