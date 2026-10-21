import type { Curriculum } from '../domain/dynamic';
import { validateCurriculum, validateLearningRequest, validateMaterial, formulaCases } from '../content/dynamic-contract.mjs';

const record = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
export function isRestorableDynamic(value: unknown): boolean {
  try {
    if (!record(value) || value.version !== 1 || !record(value.programs) || !record(value.materials) || Object.keys(value.programs).length > 30 || Object.keys(value.materials).length > 100 || JSON.stringify(value).length > 600000) return false;
    for (const [id, material] of Object.entries(value.materials)) {
      if (!record(material) || material.id !== id || !date(material.createdAt) || !['local', 'cloud'].includes(material.providerKind) || !record(material.content)) return false;
    }
    for (const [id, program] of Object.entries(value.programs)) {
      if (!record(program) || program.id !== id || !date(program.createdAt) || !['local', 'cloud'].includes(program.providerKind) || !record(program.materials) || !record(program.progress)) return false;
      const request = validateLearningRequest(program.request);
      validateCurriculum(program.proposal);
      const accepted: Curriculum | null = program.accepted ? validateCurriculum(program.accepted.curriculum) : null;
      if (program.accepted && !date(program.accepted.at)) return false;
      for (const [nodeId, materialId] of Object.entries(program.materials)) {
        if (!accepted?.nodes.some(node => node.id === nodeId) || typeof materialId !== 'string' || !Object.hasOwn(value.materials, materialId)) return false;
        const material = value.materials[materialId], content = validateMaterial(material.content, request);
        if (content.practice.kind === 'python-formula-v1' && (!record(material.validation) || material.validation.version !== 1 || !date(material.validation.at) || material.validation.referencePassed !== true || material.validation.negativeRejected !== true)) return false;
      }
      for (const [nodeId, progress] of Object.entries(program.progress)) {
        if (!accepted?.nodes.some(node => node.id === nodeId) || !Object.hasOwn(program.materials, nodeId) || !record(progress) || !Number.isInteger(progress.hintLevel) || progress.hintLevel < 0 || progress.hintLevel > 3 || !Array.isArray(progress.attempts) || progress.attempts.length > 200 || (progress.quizPassedAt !== undefined && !date(progress.quizPassedAt)) || (progress.solutionViewedAt !== undefined && !date(progress.solutionViewedAt))) return false;
        const practice = value.materials[program.materials[nodeId]].content.practice;
        for (const attempt of progress.attempts) {
          if (!record(attempt) || !date(attempt.at) || typeof attempt.id !== 'string' || typeof attempt.code !== 'string' || attempt.code.length > 12000 || typeof attempt.assisted !== 'boolean' || practice.kind !== 'python-formula-v1') return false;
          const check = attempt.check, cases = formulaCases(practice);
          if (!record(check) || typeof check.passed !== 'boolean' || !Array.isArray(check.rows) || check.rows.length > cases.length || (check.error !== null && typeof check.error !== 'string')) return false;
          if (check.rows.some((row: any, index: number) => !record(row) || JSON.stringify(row.input) !== JSON.stringify(cases[index].input) || row.expected !== cases[index].expected || row.actual !== null && !Number.isSafeInteger(row.actual) || row.passed !== (row.actual === row.expected))) return false;
          if (check.passed !== (check.error === null && check.rows.length === cases.length && check.rows.every((row: any) => row.passed))) return false;
        }
      }
    }
    return true;
  } catch { return false; }
}
