import type { Curriculum, DynamicLearning } from '../domain/dynamic';
import { DYNAMIC_ATTEMPT_LIMIT, withinDynamicCapacity } from './dynamic-capacity';
import { validateCurriculum, validateLearningRequest, validateMaterial, formulaCases } from '../content/dynamic-contract.mjs';
import { isCodePractice, isPracticeCheck } from '../content/practice-check.mjs';
import { activityAnswer, codeActivity } from '../content/dynamic-activities.mjs';
import {canonicalPreparedMaterial,canonicalPreparedProgram} from '../content/prepared/catalog';

const record = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
export function isRestorableDynamic(value: unknown): boolean {
  try {
    if (!record(value) || value.version !== 1 || !record(value.programs) || !record(value.materials) || !withinDynamicCapacity(value as DynamicLearning)) return false;
    for (const [id, material] of Object.entries(value.materials)) {
      if (!record(material) || material.id !== id || !date(material.createdAt) || !['local', 'cloud', 'prepared'].includes(material.providerKind) || !record(material.content)) return false;
      if(material.providerKind==='prepared'&&!canonicalPreparedMaterial(material as any))return false;
    }
    for (const [id, program] of Object.entries(value.programs)) {
      if (!record(program) || program.id !== id || !date(program.createdAt) || !['local', 'cloud', 'prepared'].includes(program.providerKind) || !record(program.materials) || !record(program.progress)) return false;
      if(program.providerKind==='prepared'&&!canonicalPreparedProgram(program as any))return false;
      const request = validateLearningRequest(program.request);
      validateCurriculum(program.proposal);
      const accepted: Curriculum | null = program.accepted ? validateCurriculum(program.accepted.curriculum) : null;
      if (program.accepted && !date(program.accepted.at)) return false;
      for (const [nodeId, materialId] of Object.entries(program.materials)) {
        if (!accepted?.nodes.some(node => node.id === nodeId) || typeof materialId !== 'string' || !Object.hasOwn(value.materials, materialId)) return false;
        const material = value.materials[materialId], content = validateMaterial(material.content, request);
        if(program.providerKind==='prepared'&&(material.providerKind!=='prepared'||!canonicalPreparedMaterial(material as any,request.locale)))return false;
        if (program.providerKind!=='prepared' && (isCodePractice(content.practice) || content.practice.kind === "model-review-v1" && content.practice.verification) && (!record(material.validation) || material.validation.version !== 1 || !date(material.validation.at) || material.validation.referencePassed !== true || material.validation.negativeRejected !== true || content.activitySet?.items.some(codeActivity) && material.validation.activitySetVersion !== 1)) return false;
      }
      for (const [nodeId, progress] of Object.entries(program.progress)) {
        if (!accepted?.nodes.some(node => node.id === nodeId) || !Object.hasOwn(program.materials, nodeId) || !record(progress) || !Number.isInteger(progress.hintLevel) || progress.hintLevel < 0 || progress.hintLevel > 3 || !Array.isArray(progress.attempts) || progress.attempts.length > DYNAMIC_ATTEMPT_LIMIT || (progress.quizPassedAt !== undefined && !date(progress.quizPassedAt)) || (progress.solutionViewedAt !== undefined && !date(progress.solutionViewedAt))) return false;
        const practice = value.materials[program.materials[nodeId]].content.practice;
        const items = value.materials[program.materials[nodeId]].content.activitySet?.items;
        if (items) {
          const activities = progress.activities;
          if (!record(activities) || activities.version !== 1 || !record(activities.entries) || !items.some((item: any) => item.id === activities.currentId) || Object.keys(activities.entries).length > items.length) return false;
          for (const [activityId, entry] of Object.entries(activities.entries)) {
            const activity = items.find((item: any) => item.id === activityId);
            if (!activity || !record(entry) || !Number.isInteger(entry.hintLevel) || entry.hintLevel < 0 || entry.hintLevel > 3 || entry.solutionViewedAt !== undefined && !date(entry.solutionViewedAt) || !Array.isArray(entry.attempts) || entry.attempts.length > DYNAMIC_ATTEMPT_LIMIT) return false;
            for (const attempt of entry.attempts) {
              if (!record(attempt) || typeof attempt.id !== 'string' || !date(attempt.at) || typeof attempt.assisted !== 'boolean' || typeof attempt.passed !== 'boolean') return false;
              if (codeActivity(activity)) {
                if ((attempt.check?.assessment === "execution" && attempt.check.activityId !== activity.id) || (!isCodePractice(practice) && practice.kind !== 'model-review-v1') || typeof attempt.code !== 'string' || attempt.code.length > 12000 || attempt.answers !== undefined || !isPracticeCheck(attempt.check, practice) || attempt.passed !== attempt.check.passed) return false;
              } else if (attempt.code !== undefined || attempt.check !== undefined || attempt.passed !== activityAnswer(activity, attempt.answers)) return false;
            }
          }
          if (activities.completedAt !== undefined && (!date(activities.completedAt) || !items.every((item: any) => activities.entries[item.id]?.attempts.some((attempt: any) => attempt.passed)))) return false;
        } else if (progress.activities !== undefined) return false;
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
