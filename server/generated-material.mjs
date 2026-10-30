import { validateModelMaterial } from '../src/content/dynamic-contract.mjs';
import { validateNovelMaterial } from '../src/content/dynamic-guidance.mjs';
import { validateGeneratedActivity } from '../src/content/dynamic-activities.mjs';
import { validateRuntimeExercise } from '../src/content/runtime-practice.mjs';
import {expandCompactLesson} from './compact-lesson.mjs';
import {assertWriteSolutionHidden,disclosedWriteSolution,repairWritePrompt} from './generation-privacy.mjs';

export function checkedMaterial(output, context) {
  output=expandCompactLesson(output,context);
  const content = validateNovelMaterial(validateModelMaterial(output, context.learningRequest, context.lessonFormat), context.recentMaterials);
  if(context.lessonFormat==='activities-v2'&&content.practice?.verification)for(const check of content.practice.verification.checks)assertWriteSolutionHidden(content.activitySet?.items.find(item=>item.id===check.activityId),check);
  if (context.runtimeLanguage && content.practice?.verification?.language !== context.runtimeLanguage) throw new Error('Missing runtime tests');
  return content;
}

// One bounded correction pass (at most ten exercises), never local task templates.
export async function correctedMaterial(output, context, provider, signal) {
  output=expandCompactLesson(output,context);
  try { return checkedMaterial(output, context); }
  catch (problem) {
    if (context.lessonFormat !== 'activities-v2') throw problem;
    signal.throwIfAborted();
    const lesson=structuredClone(output?.lesson??output);
    const items=lesson?.practice?.activitySet?.items;
    if (!Array.isArray(items)||items.length<5||items.length>10||items.some(item=>!['single-choice','multiple-choice','find-error','repair-code','write-code'].includes(item?.kind))) throw problem;
    const issues=items.map(item=>{
      try {
        validateGeneratedActivity(item,{kind:'model-review-v1'});
        if(context.runtimeLanguage&&['write-code','repair-code'].includes(item.kind)){
          const matches=lesson.practice.verification?.checks?.filter(check=>check.activityId===item.id);
          if(matches?.length!==1)throw new Error('Missing or duplicate runtime test');
          validateRuntimeExercise(matches[0],[item.id]);
          assertWriteSolutionHidden(item,matches[0]);
        }
        return null;
      }catch(error){return error.message;}
    });
    // Whole-lesson/novelty errors still require a fresh set. Otherwise preserve
    // individually valid exercises instead of spending a request on each one.
    const replaceAll=issues.every(issue=>issue===null)||new Set(items.map(item=>item.id)).size!==items.length;
    const fixed=[],checks=[];
    for(const [index,item] of items.entries()){
      signal.throwIfAborted();
      if(!replaceAll&&issues[index]===null){
        fixed.push(item);
        if(context.runtimeLanguage&&['write-code','repair-code'].includes(item.kind))checks.push(lesson.practice.verification.checks.find(check=>check.activityId===item.id));
        continue;
      }
      if(!replaceAll&&issues[index]===disclosedWriteSolution){
        const verification=lesson.practice.verification.checks.find(check=>check.activityId===item.id);
        fixed.push(await repairWritePrompt(item,verification,context,provider,signal));
        checks.push(verification);
        continue;
      }
      const activityDraft={id:item.id,kind:item.kind,previous:item,reason:issues[index]??'Whole lesson validation failed; generate a distinct exercise'};
      if(!/^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$/.test(activityDraft.id)||replaceAll)activityDraft.id='exercise-'+(index+1);
      const response=await provider.respond({...context,activityDraft,recentExercises:fixed.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
      if(response?.activity?.id!==activityDraft.id||response.activity.kind!==item.kind)throw new Error('Incorrect exercise correction');
      validateGeneratedActivity(response.activity,{kind:'model-review-v1'});
      fixed.push(response.activity);
      if(['write-code','repair-code'].includes(item.kind)&&context.runtimeLanguage){
        if(response.verification?.activityId!==activityDraft.id)throw new Error('Missing corrected runtime test');
        validateRuntimeExercise(response.verification,[activityDraft.id]);
        checks.push(response.verification);
      }else if(response.verification!==null)throw new Error('Unexpected exercise verification');
    }
    lesson.practice.activitySet={version:1,items:fixed};
    if(context.runtimeLanguage)lesson.practice.verification={language:context.runtimeLanguage,checks};
    signal.throwIfAborted();
    return checkedMaterial({lesson}, context);
  }
}
