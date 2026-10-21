import { validatePreflightReceipt } from '../content/variant-cases.mjs';
import { buildVariantExercise, preparedSpecs, validateVariantSpec, variantFingerprint } from '../content/exercise-templates.mjs';
import type { Profile } from '../domain/types';
import type { ExerciseAssessment, ExerciseHelpAction } from '../domain/practice';
import type { ExerciseVariant, VariantSpec, VariantPublication } from '../domain/variants';
import type { PythonExercise, PythonLesson } from '../domain/python';
import { skillForLesson } from './skills';
import { canPractice } from './lesson-flow';
import { getLessonFlow } from '../content/lesson-flows';
import type { ProgramReference } from '../domain/program';
import { programVariants, selectProgramVariant, sameProgramStep, validateProgramVariant } from './program-practice';

export function currentVariantExercise(variant: ExerciseVariant): PythonExercise {
  if (variant.exercise.rule.kind !== 'calculation' || variant.exercise.rule.contract) return variant.exercise;
  try {
    const current = buildVariantExercise(validateVariantSpec(variant.spec, variant.spec.skillId), variant.exercise.id) as PythonExercise;
    return current.rule.kind === 'calculation' && current.rule.expected === variant.exercise.rule.expected
      ? { ...variant.exercise, rule: current.rule } : variant.exercise;
  } catch { return variant.exercise; }
}

export const variantDraftId=(variant:ExerciseVariant)=>variant.lessonId+':variant-v1:'+variant.id;
export const lessonVariants=(profile:Profile,lessonId:string)=>Object.values(profile.exerciseVariants?.items??{}).filter(item=>item.lessonId===lessonId && !item.program);
export function nextPreparedSpec(profile:Profile, lesson:PythonLesson):VariantSpec {
  const skill=skillForLesson(lesson.id);
  const options=preparedSpecs(skill?.id??'') as VariantSpec[];
  if(!options.length)throw new Error('Для этой темы нет вариантов');
  return options[lessonVariants(profile,lesson.id).length%options.length];
}
export function rejectRepeatedVariant(profile: Profile, lessonId: string, spec: VariantSpec, requestedTemplateId?: string, program?: ProgramReference) {
  const recent = (program ? programVariants(profile, program) : lessonVariants(profile, lessonId)).slice(-5);
  if (recent.some(item => variantFingerprint(item.spec) === variantFingerprint(spec))) throw new Error('Модель повторила недавнее задание. Выбери другую форму или запроси другой вариант вручную.');
  if (!requestedTemplateId && recent.length >= 3 && recent.slice(-3).every(item => item.spec.templateId === spec.templateId)) throw new Error('Эта форма уже повторялась три раза подряд. Выбери другую или явно укажи нужную форму.');
}
export function createVariant(profile:Profile,lesson:PythonLesson,parentExerciseId:string,spec:VariantSpec,origin:ExerciseVariant['origin'],purpose:ExerciseVariant['purpose'],id:string,at:string,publication:VariantPublication={}):Profile {
  const skill=skillForLesson(lesson.id),flow=getLessonFlow(lesson.id);
  if(!skill||!flow||(!publication.program && !canPractice(profile,flow))||!lesson.exercises.some(item=>item.id===parentExerciseId))throw new Error('Сначала открой практику этой темы');
  const validated=validateVariantSpec(spec,skill.id) as VariantSpec;
  if (publication.program) validateProgramVariant(profile, publication.program, validated, lesson.id);
  if(!/^[a-z0-9-]{8,80}$/.test(id)||profile.exerciseVariants?.items[id])throw new Error('Недопустимый ID');
  if(Object.keys(profile.exerciseVariants?.items??{}).length>=200)throw new Error('Уже сохранено 200 вариантов. Старые работы остаются доступны.');
  if (publication.requestedTemplateId && validated.templateId !== publication.requestedTemplateId) throw new Error('Другая форма задания');
  if (origin === 'ai') rejectRepeatedVariant(profile, lesson.id, validated, publication.requestedTemplateId, publication.program);
  if (origin === 'ai' || validated.templateVersion === 2 || publication.program) {
    validatePreflightReceipt(validated, publication.preflight);
    if (origin === 'ai' && !['local','cloud'].includes(publication.providerKind ?? '')) throw new Error('Не указан источник модели');
  } else if (!preparedSpecs(skill.id).some(registered => variantFingerprint(registered) === variantFingerprint(validated))) throw new Error('Неизвестное подготовленное задание');
  const previous=publication.relatedVariantId ? profile.exerciseVariants?.items[publication.relatedVariantId] : (publication.program ? programVariants(profile,publication.program) : lessonVariants(profile,lesson.id)).at(-1);
  if (publication.relatedVariantId && (!previous || (publication.program ? !sameProgramStep(previous.program, publication.program) : previous.lessonId !== lesson.id || previous.program))) throw new Error('Другая история помощи');
  const parentHelp=publication.program ? undefined : profile.lessonPractice?.[lesson.id]?.versions[String(lesson.practiceVersion)]?.exercises[parentExerciseId]?.help;
  const related=previous?.help.solutionViewedAt??previous?.help.relatedSolutionViewedAt??parentHelp?.solutionViewedAt;
  const variant:ExerciseVariant={id,version:1,spec:validated,lessonId:lesson.id,parentExerciseId,origin,purpose,createdAt:at,program:publication.program ? {...publication.program} : undefined,
    preflight: publication.preflight ? structuredClone(publication.preflight) : undefined, providerKind: origin === 'ai' ? publication.providerKind : undefined,
    exercise:buildVariantExercise(validated,'variant-'+id) as PythonExercise,help:{hintLevel:0,...(purpose==='reinforce'&&related?{relatedSolutionViewedAt:related}:{})},attempts:[]};
  const next = {...profile,exerciseVariants:{version:1 as const,items:{...profile.exerciseVariants?.items,[id]:variant},activeByLesson:publication.program ? profile.exerciseVariants?.activeByLesson ?? {} : {...profile.exerciseVariants?.activeByLesson,[lesson.id]:id}}};
  return publication.program ? selectProgramVariant(next, publication.program, id) : next;
}
export function chooseVariant(profile:Profile,lessonId:string,id?:string):Profile {
  if(id&&(profile.exerciseVariants?.items[id]?.lessonId!==lessonId || profile.exerciseVariants.items[id].program))return profile;
  return {...profile,exerciseVariants:{version:1,items:profile.exerciseVariants?.items??{},activeByLesson:{...profile.exerciseVariants?.activeByLesson,[lessonId]:id}}};
}
export function variantHelp(profile:Profile,id:string,action:ExerciseHelpAction,at:string):Profile {
  const item=profile.exerciseVariants?.items[id];if(!item)return profile;
  const help=action==='solution'?{...item.help,solutionViewedAt:item.help.solutionViewedAt??at}:action==='similar-example'?{...item.help,hintLevel:Math.max(2,item.help.hintLevel),similarExampleViewedAt:item.help.similarExampleViewedAt??at}:{...item.help,hintLevel:Math.min(3,item.help.hintLevel+1)};
  return {...profile,exerciseVariants:{...profile.exerciseVariants!,items:{...profile.exerciseVariants!.items,[id]:{...item,help}}}};
}
export function checkVariant(profile:Profile,id:string,lesson:PythonLesson,assessment:ExerciseAssessment,at:string):Profile {
  const item=profile.exerciseVariants?.items[id],context=assessment.context;
  if(!item||item.lessonId!==lesson.id||context.lessonId!==lesson.id||context.exerciseId!==item.exercise.id||context.practiceVersion!==lesson.practiceVersion||assessment.results.length!==2||
    assessment.results[0].id!==item.exercise.id+':output'||assessment.results[1].id!==item.exercise.id+':print')return profile;
  const passed=context.execution.status==='success'&&assessment.results.every(result=>result.passed);
  const failedTests=assessment.results.filter(result=>!result.passed).map(result=>result.id),help={...item.help};
  const metadata={contractVersion:assessment.contract?.version,failedCriteria:assessment.contract?.checks.filter(check=>!check.passed).map(check=>check.kind)};
  const attempt={...metadata,at,code:context.code,passed,help,failedTests};
  return {...profile,exerciseVariants:{...profile.exerciseVariants!,items:{...profile.exerciseVariants!.items,[id]:{...item,attempts:[...item.attempts,attempt]}}},
    attempts:[...profile.attempts,{...metadata,lessonId:lesson.id,courseId:lesson.courseId,exerciseId:item.exercise.id,practiceVersion:lesson.practiceVersion,variantId:id,at,passed,assistance:help,failedTests}]};
}
