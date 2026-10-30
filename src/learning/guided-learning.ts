import { validateGuidance } from '../content/dynamic-guidance.mjs';
import type { DynamicLearning, DynamicProgram, GuidanceDecision } from '../domain/dynamic';
import type { GenerationInput, GenerationTarget } from '../ai/generation-jobs';
import { dynamicMaterial, dynamicProgress, topicFacts } from './dynamic';
import { studyFacts } from './dynamic-memory';

export function guidanceContext(program: DynamicProgram) {
  return { completedNodeIds: program.accepted?.curriculum.nodes.filter(node => topicFacts(dynamicProgress(program, node.id)).completed).map(node => node.id) ?? [],
    reinforcedNodeIds: program.guide?.decisions.filter(item => item.decision.kind === 'reinforce').map(item => item.sourceNodeId) ?? [] };
}
export function checkedDecision(program: DynamicProgram, nodeId: string, decision: GuidanceDecision): GuidanceDecision {
  return validateGuidance(decision, { curriculum: program.accepted?.curriculum, guidance: guidanceContext(program), node: program.accepted?.curriculum.nodes.find(node => node.id === nodeId) });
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
  const recentMaterials = Object.values(program.materials).slice(-2).flatMap(id => {
    const content = state.materials[id]?.content;
    return content ? [{ title: content.title, examples: content.sections.flatMap(section => section.example ? [section.example.slice(0, 500)] : []).slice(0, 3), prompts: content.activitySet?.items.slice(0, 10).map(item => item.prompt) ?? [], explanations: content.sections.slice(0, 2).map(section => section.body.slice(0, 500)), ...(content.practice.kind === 'python-output-v1' ? { outputLines: content.practice.lines } : {}) }] : [];
  });
  return { key, target: { kind: next ? 'guidance' : 'material', programId: program.id, nodeId, automatic: true }, input: {
    intent: next ? 'curriculum-next' : 'curriculum-material', request: program.request, curriculum: program.accepted.curriculum, nodeId,
    revisionNote: '', lessonFormat: 'activities-v2', studyFacts: studyFacts({ ...program, personalization: { enabled: true, at: '' } }),
    ...(next ? { guidance: guidanceContext(program) } : { recentMaterials }),
  } };
}
