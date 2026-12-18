import { browserPlanTopicMismatchNodes, choiceReplacementRoles, hasMixedAlphabetWord, validateGeneratedCurriculum, validateModelMaterial } from '../src/content/dynamic-contract.mjs';
import { validateNovelMaterial } from '../src/content/dynamic-guidance.mjs';
import { validateGeneratedActivity } from '../src/content/dynamic-activities.mjs';
import { validateRuntimeExercise } from '../src/content/runtime-practice.mjs';
import {expandCompactLesson,shuffleChoices,usesCompactLesson} from './compact-lesson.mjs';
import {generateNodeChoiceCorrections} from './choice-code-pool.mjs';
import {withIndependentNegativeProbe} from './negative-probe.mjs';
import {assertSubjectActivity,assertSubjectTheory,makeSubjectConditionRepairIncorrect,makeSubjectIntervalRepairIncorrect,makeSubjectParityRepairIncorrect,makeSubjectSumRepairIncorrect,makeSubjectUninitializedVariableRepairIncorrect,repairBooleanFindError,repairRepeatedBooleanPractice,repairSubjectExerciseKindMismatch,subjectBooleanPrecedenceMisclaimed,subjectBooleanResultKeyMismatch,subjectBooleanResultUnderspecified,subjectChoiceContradictsTheory,subjectExerciseKindMismatch,subjectFindErrorMarksArithmeticOperation,subjectNegationMarkedInvalid,subjectQuality,subjectPseudocodeMissingStructure,subjectRecursiveMarkedSequential,subjectRepairAlreadyCorrect,subjectRepairTargetMismatch,subjectRuntimeClaim,subjectSingularChoiceHasMultipleKeys,subjectWriteTaskNotAlgorithmic,unexpectedJavaScript,unexpectedPython} from './subject-lesson-quality.mjs';
import {assertWriteSolutionHidden,disclosedWriteSolution,repairWritePrompt} from './generation-privacy.mjs';
import {nodeEventTaskFor,repairNodeEventActivity} from './node-event-source.mjs';
import {assertPlanGoalCoverage,browserEventProgramGoal,expandCompactCurriculum} from './compact-curriculum.mjs';
import {applyPlanOutcomeRepair} from './plan-outcome-repair.mjs';
import {isNodeLanguage,requiresBrowserApi} from '../src/content/execution-contract.mjs';

export const repairAlreadyCorrect = 'Repair starter claimed to need no changes';
function conciseTheoryFacts(sections,maxLength=185){
 const seen=new Set(),facts=[];
 for(const section of sections){
  const body=String(section?.body??'');
  for(const sentence of body.split(/(?<=[.!?])\s+|[\r\n]+/u).map(value=>value.trim()).filter(value=>value.length>=20&&value.length<=maxLength)){
   const key=sentence.normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ');
   if(!seen.has(key)){seen.add(key);facts.push(sentence);}
  }
 }
 return facts;
}
export function makeTheoryQuoteChoice(activity, sections, locale='ru'){
  if(!['single-choice','multiple-choice'].includes(activity?.kind)||!Array.isArray(activity.options)||!Array.isArray(activity.answers)||!Array.isArray(sections))return null;
  const theory=sections.map(section=>String(section?.body??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ')).join(' ');
  const supported=activity.options.map((option,index)=>({option,index})).filter(({option})=>theory.includes(String(option).normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ').trim()));
  if(!supported.some(({index})=>!activity.answers.includes(index)))return null;
  const lowerFirst=value=>value[0].toLocaleLowerCase()+value.slice(1);
  if(activity.kind==='single-choice'){
    const correct=supported.find(({index})=>activity.answers.includes(index))??supported[0];
    const fact=correct.option.trim();
    if(fact.length>210)return {...activity,title:locale==='ru'?'Проверь утверждение':'Check the statement',
      prompt:locale==='ru'?`Согласно теории, верно ли утверждение: «${fact}»?`:`According to the theory, is this statement true: “${fact}”?`,
      options:locale==='ru'?['Да','Нет']:['Yes','No'],answers:[0],
      explanation:locale==='ru'?`Это утверждение прямо сказано в теории: «${fact}».`:`The theory directly states: “${fact}”.`};
    return {...activity,title:locale==='ru'?'Найди факт из теории':'Find the fact from the theory',
      prompt:locale==='ru'?'Выбери одно утверждение, прямо сказанное в теории.':'Choose the one statement directly stated in the theory.',
      options:[fact,...(locale==='ru'
        ? [`Теория отрицает, что ${lowerFirst(fact)}`,`В теории сказано обратное: ${lowerFirst(fact)}`]
        : [`The theory denies that ${lowerFirst(fact)}`,`The theory states the opposite: ${lowerFirst(fact)}`])],
      answers:[0],explanation:locale==='ru'?`Теория прямо утверждает: ${fact}`:`The theory directly states: ${fact}`};
  }
  if(supported.length===1){
    const original=supported[0].option.trim();
    const fact=original.length<=185?original:conciseTheoryFacts(sections).find(value=>theory.includes(value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ')));
    if(!fact)return null;
    const lower=lowerFirst(fact);
    return {...activity,title:locale==='ru'?'Выбери факты из теории':'Choose facts from the theory',
      prompt:locale==='ru'?'Выбери все утверждения, верные согласно теории.':'Choose all statements supported by the theory.',
      options:[fact,...(locale==='ru'
        ? [`Теория прямо утверждает: ${lower}`,`Теория отрицает, что ${lower}`,`В теории сказано обратное: ${lower}`]
        : [`The theory directly states: ${lower}`,`The theory denies that ${lower}`,`The theory states the opposite: ${lower}`])],
      answers:[0,1],explanation:locale==='ru'?'Первые два утверждения верно передают факт из теории; остальные его отрицают.':'The first two statements accurately reflect the theory; the others deny it.'};
  }
  if(supported.length<2)return null;
  const options=activity.options.slice(),answers=supported.map(({index})=>index),all=supported.length===options.length;
  if(all){
    const index=answers.pop();
    options[index]=locale==='ru'?'Ни одно из утверждений выше не подтверждается теорией.':'None of the statements above is supported by the theory.';
  }
  return {...activity,title:locale==='ru'?'Выбери факты из теории':'Choose facts from the theory',
    prompt:locale==='ru'?'Выбери все утверждения, прямо сказанные в теории.':'Choose all statements directly stated in the theory.',
    options,answers,explanation:locale==='ru'?'Отметь факты, прямо подтверждённые теорией.':'Select the facts directly supported by the theory.'};
}
// Reject an explicit contradiction in new repair tasks; this is a local
// consistency rule, never a proof of syntax or an AI assessment.
export function assertRepairNeedsChange(activity){
 if(activity?.kind==='repair-code'&&(/^(?:(?:(?:этот )?(?:код|псевдокод|алгоритм)) уже (?:корректен|правилен|верен|верный|работает (?:правильно|корректно)|корректно работает|корректно выполняет условие)|(?:псевдокод|код|алгоритм) уже работает правильно(?:,? поэтому [\s\S]*)?|(?:в (?:коде|псевдокоде|алгоритме) )?(?:нет ошибок|ошибок нет|нет необходимости в исправлении|исправления не требуется)|(?:the (?:provided )?(?:code|pseudocode|algorithm)|this (?:code|pseudocode|algorithm)) is already correct|(?:no changes are (?:needed|required)|there are no errors|the starter already (?:works|satisfies the task)))(?:[\s.!,:]|$)/iu.test(activity.explanation.trim())||
  /^(?:псевдокод|код|алгоритм) уже содержит правильн[а-яё]* (?:алгоритм|код|решение)[\s\S]{0,180}(?:уже исправлен|исправления не требуется|no changes are needed)/iu.test(activity.explanation.trim())))throw new Error(repairAlreadyCorrect);
}

const mixedProse = 'Generated prose mixes Cyrillic and Latin within one word';
const falseError = 'Find-error explanation claims every option is correct';
const invalidZigExample = 'Zig example contains a shell command or an invented std.io call';
const missingZigStd = 'Standalone Zig code calls std.debug.print without declaring std';
const incompleteZigExample = 'Zig theory example calls std.debug.print outside a complete program';
const repeatedZigTheory = 'Zig lesson repeats the same explanation in multiple sections';
const nodeBrowserExample = 'JavaScript example requires a browser API unavailable in Node.js';
const repeatedTheory = 'Lesson repeats the same theory content in multiple sections';
const isZig = subject => subject.kind === 'language' && subject.title.trim().toLowerCase() === 'zig';

export function assertDistinctTheorySections(sections){
 const ignored=new Set(['а','в','во','для','и','из','на','не','по','с','со','к','у','о','об','как','что','это','можно','каждый','каждая','каждое','чтобы','the','a','an','and','or','for','to','in','on','of','is','are','each','this','that']);
 const tokens=value=>new Set((String(value??'').normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{N}_]+/gu)??[])
  .map(token=>token.length>=5?token.slice(0,5):token).filter(token=>!ignored.has(token)));
 const semanticTokens=value=>new Set([...tokens(value)].map(token=>
  ['print','вывод','показ','отобр','печат','displ','show'].includes(token)?'display':token));
 const similarity=(left,right)=>{
  const a=tokens(left),b=tokens(right);
  if(!a.size||!b.size)return 0;
  let shared=0;for(const token of a)if(b.has(token))shared++;
  return shared/(a.size+b.size-shared);
 };
 const overlap=(left,right)=>{
  const a=tokens(left),b=tokens(right);
  if(!a.size||!b.size)return 0;
  let shared=0;for(const token of a)if(b.has(token))shared++;
  return shared/Math.min(a.size,b.size);
 };
 const repeatsSentence=(left,right)=>{
  const sentences=value=>String(value??'').split(/(?<=[.!?])\s+|\r?\n+/u).map(text=>semanticTokens(text)).filter(set=>set.size>=3);
  return sentences(left).some(a=>sentences(right).some(b=>{
   let shared=0;for(const token of a)if(b.has(token))shared++;
   return shared/Math.min(a.size,b.size)>=0.75;
  }));
 };
 for(let i=0;i<sections.length;i++)for(let j=i+1;j<sections.length;j++){
  const a=sections[i],b=sections[j];
  const titleSimilarity=similarity(a.title,b.title),bodySimilarity=similarity(a.body,b.body);
  // Same title with only a small paraphrase in the theory is a duplicate
  // lesson section even when examples use different literals.
  const paraphrasedCore=overlap(a.title,b.title)>=0.66&&overlap(a.body,b.body)>=0.66;
  // A near-subset of the shorter body is also a duplicate when a model adds
  // a second clause and renames the section (observed in a fresh 8B lesson).
  const repeatedBodyCore=overlap(a.body,b.body)>=0.8;
  const repeatedSentenceCore=repeatsSentence(a.body,b.body);
  if((titleSimilarity>=0.8&&bodySimilarity>=0.72)||bodySimilarity>=0.78||paraphrasedCore||repeatedBodyCore||repeatedSentenceCore)throw new Error(repeatedTheory);
 }
}

function assertNodeTheoryExamples(content,subject){
 if(isNodeLanguage(subject)&&content.sections.some(section=>requiresBrowserApi(section.example??'')))throw new Error(nodeBrowserExample);
}
export const nodeBrowserGoalMismatch='Node.js lesson exercises do not practice the requested browser DOM or event topic';
export function assertNodeBrowserGoalPractice(content,context){
 const subject=context.learningRequest?.subject;
 if(!isNodeLanguage(subject)||!['javascript','typescript'].includes(context.runtimeLanguage))return;
 const goal=context.learningRequest?.goal??'',topic=[context.node?.title,context.node?.outcome].join(' ');
 const wantsDom=/(?:\bdom\b|document object model|объектн[а-яё]*\s+модел[а-яё]*\s+документ)/iu.test(goal);
 const wantsEvents=/(?:\bevents?\b|событи[а-яё]*)/iu.test(goal);
 const domTopic=/(?:\bdom\b|document object model|\bdom[- ]node\b|узел[а-яё]*\s+dom)/iu.test(topic);
 const eventTopic=/(?:\bevents?\b|событи[а-яё]*)/iu.test(topic);
 const sourceText=(content.activitySet?.items??[]).flatMap(item=>[item.prompt,item.starter,...(item.options??[])]).filter(value=>typeof value==='string').join('\n');
 const domObject= /\b(?:const|let|var)\s+[\p{L}_$][\w$]*\s*=\s*\{[^}]{0,220}\b(?:id|tag|tagName|text|textContent|children|attributes)\s*:/iu.test(sourceText);
 const eventTargetObject=/(?:["']target["']\s*:\s*\{[^}]{0,160}["'](?:id|tag|tagName|text|textContent|children|attributes)["']\s*:|\bevent\s*\.\s*target\s*\.\s*(?:id|tagName|textContent)\b)/iu.test(sourceText);
 if(wantsDom&&domTopic&&!domObject&&!eventTargetObject)throw new Error(nodeBrowserGoalMismatch);
 if(wantsEvents&&eventTopic&&!/(?:\bevent\s*\.\s*type\b|["']?type["']?\s*:\s*["'][\p{L}_-]+["'])/iu.test(sourceText))throw new Error(nodeBrowserGoalMismatch);
}
function assertNodeActivity(activity,subject,context){
 if(!isNodeLanguage(subject))return;
 if(['repair-code','write-code'].includes(activity.kind)&&['javascript','typescript'].includes(context?.runtimeLanguage))return;
 const sources=[activity.prompt,activity.starter,...(activity.kind==='find-error'?activity.options:[])];
 if(sources.some(source=>typeof source==='string'&&requiresBrowserApi(source)))throw new Error(nodeBrowserExample);
}

function assertZigExample(source, standalone = false) {
  if (/^\s*zig\s+(?:run|build(?:-exe)?|test|fmt)\b/m.test(source ?? '') ||
    /\bstd\s*\.\s*io\s*\.\s*(?:print|write|flush)\s*\(/.test(source ?? '')) {
    throw new Error(invalidZigExample);
  }
  const callsPrint = /\bstd\s*\.\s*debug\s*\.\s*print\s*\(/.test(source ?? '');
  const hasMain = /\bpub\s+fn\s+main\s*\(/.test(source ?? '');
  if (callsPrint && standalone && !hasMain) throw new Error(incompleteZigExample);
  if (callsPrint && hasMain && !/\b(?:const|var)\s+std\b/.test(source)) {
    throw new Error(missingZigStd);
  }
}
const untranslatedProse = 'Lesson prose does not match the requested locale';
function assertLessonLocale(fields,locale,outputLines=[]) {
  if(!['ru','en'].includes(locale))return;
  for(const field of fields) {
    // Quoted literals, code and expected output must retain the original language.
    for(const line of String(field??'').split(/\r?\n/u)){
      if(outputLines.includes(line.trim()))continue;
      const prose=line.replace(/`[^`]*`|«[^»]*»|"[^"]*"|'[^']*'|https?:\/\/\S+/gu,' ').trim();
      if(locale==='ru'&&!/[а-яё]/iu.test(prose)&&
        (/^(?:which|what|why|how|choose|select|write|identify|find|fix|correct|implement|create|complete|explain|predict|determine|calculate|remove|replace)\s+[a-z]/iu.test(prose)||
        /\b(?:the|this|these|returns|prints|because|displays|outputs|is|are|will|should)\b/iu.test(prose)&&prose.match(/\b[a-z]{2,}\b/giu)?.length>=4))throw new Error(untranslatedProse);
      if(locale==='en'&&(prose.match(/[а-яё]{2,}/giu)?.length??0)>=3)throw new Error(untranslatedProse);
    }
  }
}

function assertActivityProse(activity, outputLines, zig, locale) {
  const sentences=(activity.options??[]).filter(option=>!/[{}();=<>]/u.test(option)&&option.trim().split(/\s+/u).length>=4);
  assertLessonLocale([activity.prompt,activity.explanation,...sentences],locale,outputLines);
  assertProse([activity.title, activity.prompt, activity.explanation], outputLines);
  const claimsNoError = /(?:ошибк[аи]\s+нет|нет\s+ошибк[и]|ошибок\s+не\s+обнаружено|ошибки\s+отсутствуют|no\s+errors?|there\s+is\s+no\s+error)/iu.test(activity.explanation);
  const selectedOptionClaimsError = activity.kind === 'find-error' && Array.isArray(activity.options) && Array.isArray(activity.answers) && activity.answers.some(index => {
    const option = activity.options[index];
    return typeof option === 'string' && option.trim().length<=80 && !/[`{};()=<>]/u.test(option) && /(?:ошиб(?:к[аи]|очк[аи])|неверн[а-яё]*|неправильн[а-яё]*|incorrect|wrong|error|mistake)/iu.test(option);
  });
  if (activity.kind === 'find-error' && (
    /^(?:все (?:варианты|фрагменты) (?:кода )?(?:верны|корректны|правильные)|(?:all|both) (?:options|snippets) are (?:correct|valid))(?:[\s.!,:]|$)/iu.test(activity.explanation.trim()) ||
    (selectedOptionClaimsError && claimsNoError)
  )) {
    throw new Error(falseError);
  }
  if (zig && activity.kind === 'find-error') {
    activity.options.forEach((source, index) => {
      if (!activity.answers.includes(index)) assertZigExample(source);
    });
  }
}

function assertProse(fields, outputLines = []) {
  for (const field of fields) {
    let prose = field;
    // Quoted expected values and standalone output lines remain exact data.
    for (const line of outputLines) {
      for (const [left, right] of [['«', '»'], ['"', '"'], ["'", "'"], ['`', '`']]) {
        prose = prose.replaceAll(left + line + right, ' ');
      }
    }
    if (prose.split('\n').some(line => !outputLines.includes(line) && hasMixedAlphabetWord(line))) throw new Error(mixedProse);
  }
}

function activityOutputLines(checks, id) {
  const tests = Array.isArray(checks) && checks.find(check => check?.activityId === id)?.tests;
  return Array.isArray(tests)
    ? tests.flatMap(test => typeof test?.stdout === 'string' ? test.stdout.split('\n') : []).filter(hasMixedAlphabetWord)
    : [];
}

function discardChoiceChecks(output, context) {
  if (context.lessonFormat !== 'activities-v2' || !context.runtimeLanguage) return output;
  const lesson = output?.lesson ?? output;
  const verification = lesson?.practice?.verification;
  const items = (lesson?.practice?.activitySet ?? lesson?.activitySet)?.items;
  if (!Array.isArray(verification?.checks) || !Array.isArray(items)) return output;
  const choiceIds = new Set(items.filter(item => Object.hasOwn(choiceReplacementRoles, item?.kind)).map(item => item.id));
  // The runtime accepts checks only for code-writing tasks. Preserve every
  // other entry for strict validation, including unknown IDs and duplicates.
  const checks = verification.checks.filter(check => !choiceIds.has(check?.activityId));
  if (checks.length === verification.checks.length) return output;
  const normalized = { ...lesson, practice: { ...lesson.practice, verification: { ...verification, checks } } };
  return lesson === output ? normalized : { ...output, lesson: normalized };
}

export function checkedMaterial(output, context) {
  output=discardChoiceChecks(expandCompactLesson(output,context), context);
  if(context.lessonFormat==='activities-v2'){
    const lesson=output?.lesson??output,practice=lesson?.practice,activitySet=practice?.activitySet??lesson?.activitySet;
    const quality=subjectQuality(context.learningRequest,lesson?.sections??[]);
    if(quality?.restrictPython&&Array.isArray(activitySet?.items)){
      const items=activitySet.items.map(item=>makeSubjectUninitializedVariableRepairIncorrect(item)??item);
      if(items.some((item,index)=>item!==activitySet.items[index])){
        const normalizedLesson=practice?.activitySet
          ?{...lesson,practice:{...practice,activitySet:{...practice.activitySet,items}}}
          :{...lesson,activitySet:{...activitySet,items}};
        output=output===lesson?normalizedLesson:{...output,lesson:normalizedLesson};
      }
    }
  }
  const content = validateNovelMaterial(validateModelMaterial(output, context.learningRequest, context.lessonFormat), context.recentMaterials);
  if (context.lessonFormat === 'activities-v2') {
    const grounded = context.lessonTransport === 'grounded-v1';
    if (!grounded) assertProse([content.title, ...content.sections.flatMap(section => [section.title, section.body, section.explanation])]);
    if(context.lessonTransport!=='runtime-v1')assertDistinctTheorySections(content.sections);
    assertLessonLocale(content.sections.flatMap(section=>[section.body,section.explanation]),context.learningRequest.locale);
    const zig = isZig(context.learningRequest.subject);
    const subject = subjectQuality(context.learningRequest,content.sections);
    assertSubjectTheory(content,subject);
    assertNodeTheoryExamples(content,context.learningRequest.subject);
    if (zig) {
      for (const section of content.sections) assertZigExample(section.example, true);
      const explanations = content.sections.map(section=>section.body.trim().replace(/\s+/gu,' ').toLowerCase());
      if (new Set(explanations).size !== explanations.length) throw new Error(repeatedZigTheory);
    }
    for (const item of content.activitySet?.items ?? []) {
      assertRepairNeedsChange(item);
      assertSubjectActivity(item,subject,content.sections);
      assertNodeActivity(item,context.learningRequest.subject,context);
      if (!grounded) assertActivityProse(item, activityOutputLines(content.practice.verification?.checks, item.id), zig, context.learningRequest.locale);
    }
    assertNodeBrowserGoalPractice(content,context);
  }
  if(context.lessonFormat==='activities-v2'&&content.practice?.verification)for(const check of content.practice.verification.checks)assertWriteSolutionHidden(content.activitySet?.items.find(item=>item.id===check.activityId),check);
  if (context.runtimeLanguage && content.practice?.verification?.language !== context.runtimeLanguage) throw new Error('Missing runtime tests');
  return content;
}

const classifyPlanFailure = error => ({
    BROWSER_PLAN_OUTCOME: 'plan-browser-api',
    BROWSER_PLAN_TOPIC_MISMATCH: 'plan-topic-mismatch',
    PLAN_REPEATED_TOPIC: 'repeated-plan-topic',
    PLAN_NO_PROGRESSION: 'plan-missing-progression',
    PLAN_VAGUE_OUTCOME: 'plan-vague-outcome',
    PLAN_GOAL_COVERAGE: 'plan-goal-coverage',
    PLAN_UNAVAILABLE_PRACTICE: 'plan-unavailable-practice',
    PLAN_UNREQUESTED_PROGRAMMING: 'plan-unrequested-programming',
    PLAN_FACT_CONTRADICTION: 'plan-fact-contradiction',
  })[error?.code] ?? ({
    'Недопустимая структура программы': 'plan-shape',
    'Недопустимая тема программы': 'plan-node-shape',
    'Программа смешивает алфавиты в одном слове': 'plan-mixed-script',
    'В каждом новом модуле должно быть 10 занятий': 'plan-lesson-count',
    'Compact curriculum contains an untranslated phrase': 'plan-untranslated-phrase',
    'Invalid compact curriculum': 'plan-compact-shape',
  })[error?.message] ?? 'invalid-content';

export function curriculumCorrectionReason(error) {
  const reason = new Map([
    ['BROWSER_PLAN_OUTCOME', 'Browser API in a graded Node.js outcome'],
    ['BROWSER_PLAN_TOPIC_MISMATCH', 'A DOM or event lesson outcome describes generic console output instead of the topic and a Node.js-checkable result'],
    ['PLAN_REPEATED_TOPIC', 'Repeated lesson titles or outcomes'],
    ['PLAN_NO_PROGRESSION', 'No progression between lessons'],
    ['PLAN_VAGUE_OUTCOME', 'A subject lesson outcome only names understanding or knowledge without an observable action'],
    ['PLAN_GOAL_COVERAGE', 'The plan omits an explicit part of the learner goal'],
    ['PLAN_UNAVAILABLE_PRACTICE', 'A subject lesson requires physical assembly or a graphical editor that is not available'],
    ['PLAN_UNREQUESTED_PROGRAMMING', 'A subject lesson requires writing a program although no programming language was selected'],
    ['PLAN_FACT_CONTRADICTION', 'A subject lesson includes an incorrect arithmetic example'],
  ]).get(error?.code);
  if (reason) return reason;
  if ((error?.planValidationReason ?? classifyPlanFailure(error)) === 'plan-untranslated-phrase') {
    return 'Translate every title and outcome into the requested learner language. Do not leave any English phrase in a non-English curriculum. Preserve the same ten lesson topics and their order.';
  }
  return undefined;
}

export async function correctedCurriculum(output, context, provider, signal) {
  const subject = context.learningRequest?.subject;
  try {
    return assertPlanGoalCoverage(validateGeneratedCurriculum(output, context.planFormat, subject),context.learningRequest);
  } catch (error) {
    if(error?.code==='BROWSER_PLAN_TOPIC_MISMATCH') {
      if(provider.engine==='embedded'&&context.planFormat==='ten-lessons-v1'&&!context.previousCurriculum&&browserEventProgramGoal(context.learningRequest)){
        signal.throwIfAborted();
        const replacement=await provider.respond({...context,compactCurriculum:true},signal);
        signal.throwIfAborted();
        try{return expandCompactCurriculum(replacement,context)}
        catch(replacementError){replacementError.planValidationReason=classifyPlanFailure(replacementError);throw replacementError}
      }
      const nodes=browserPlanTopicMismatchNodes(output,subject).map(({id,title,outcome})=>({id,title,outcome}));
      signal.throwIfAborted();
      const replacement=await provider.respond({...context,planOutcomeRepair:nodes},signal);
      signal.throwIfAborted();
      try { return assertPlanGoalCoverage(validateGeneratedCurriculum(applyPlanOutcomeRepair(output,replacement,nodes),context.planFormat,subject),context.learningRequest); }
      catch (replacementError) { replacementError.planValidationReason=classifyPlanFailure(replacementError); throw replacementError; }
    }
    const reason = curriculumCorrectionReason(error);
    if (!reason) { error.planValidationReason=classifyPlanFailure(error); throw error; }
    signal.throwIfAborted();
    const compact = provider.engine === 'embedded' && context.planFormat === 'ten-lessons-v1' && !context.previousCurriculum;
    const replacement = await provider.respond({ ...context, ...(compact ? {compactCurriculum: true, correction: {reason}} : {correction: {reason}}) }, signal);
    signal.throwIfAborted();
    try { return compact ? expandCompactCurriculum(replacement, context) : assertPlanGoalCoverage(validateGeneratedCurriculum(replacement, context.planFormat, subject),context.learningRequest); }
    catch (replacementError) { replacementError.planValidationReason=classifyPlanFailure(replacementError); throw replacementError; }
  }
}

// One bounded correction pass (at most ten exercises), never local task templates.
export async function correctedMaterial(output, context, provider, signal, execute, recoveryDepth=0) {
  if(recoveryDepth>1)throw new Error('Bounded subject recovery exhausted');
  const repairNegative = execute && provider.engine === 'embedded' && context.lessonFormat === 'activities-v2' &&
    ['javascript', 'typescript', 'python'].includes(context.runtimeLanguage);
  const normalizeChecks = value => {
    if (!repairNegative) return value;
    const lesson = value?.lesson ?? value;
    const verification = lesson?.practice?.verification;
    if (!Array.isArray(verification?.checks)) return value;
    const checks = verification.checks.map(check=>withIndependentNegativeProbe(check,context.runtimeLanguage));
    if (checks.every((check,index)=>check===verification.checks[index])) return value;
    const normalized = {...lesson,practice:{...lesson.practice,verification:{...verification,checks}}};
    return value === lesson ? normalized : {...value,lesson:normalized};
  };
  const repeatedPromptMessage='Модель повторила условие задания. Материал не опубликован.';
  const repairRepeatedSubjectPrompts=async value=>{
    const lesson=value?.lesson??value,items=lesson?.practice?.activitySet?.items;
    const subject=subjectQuality(context.learningRequest,lesson?.sections??[]);
    if(!subject||context.runtimeLanguage||!Array.isArray(items))return null;
    const normalizePrompt=prompt=>String(prompt??'').toLowerCase().replace(/\s+/gu,' ').trim();
    const seen=new Set(),duplicates=[];
    for(const [index,item] of items.entries()){const key=normalizePrompt(item.prompt);if(seen.has(key))duplicates.push(index);else seen.add(key);}
    const issues=new Map();
    for(const [index,item] of items.entries()){
      try{assertSubjectActivity(item,subject,lesson.sections);}catch(error){
        if([subjectPseudocodeMissingStructure,subjectRepairAlreadyCorrect,subjectRepairTargetMismatch,subjectExerciseKindMismatch,subjectBooleanResultUnderspecified,subjectBooleanResultKeyMismatch,subjectBooleanPrecedenceMisclaimed,subjectFindErrorMarksArithmeticOperation,subjectSingularChoiceHasMultipleKeys,subjectChoiceContradictsTheory].includes(error.message))issues.set(index,error.message);
      }
    }
    const repairIndices=[...new Set([...duplicates,...issues.keys()])];
    if(!repairIndices.length)return null;
    const checks=lesson.practice.verification?.checks;
    for(const index of repairIndices){
      signal.throwIfAborted();
      const item=items[index],recent=items.filter((_,other)=>other!==index);
      const issue=issues.get(index),duplicate=duplicates.includes(index);
      const deterministic=repairSubjectExerciseKindMismatch(item,issue,context.learningRequest.locale);
      if(deterministic){
        validateGeneratedActivity(deterministic,{kind:'model-review-v1'});
        assertSubjectActivity(deterministic,subject,lesson.sections);
        assertNodeActivity(deterministic,context.learningRequest.subject,context);
        assertActivityProse(deterministic,activityOutputLines(checks,deterministic.id),isZig(context.learningRequest.subject));
        items[index]=deterministic;
        continue;
      }
      const reason=context.learningRequest.locale==='ru'
        ?[duplicate?'Условие этого задания дословно повторяет другое в том же уроке. Перепиши его так, чтобы условие проверяло другую конкретную ситуацию.':'',
          issue===subjectPseudocodeMissingStructure?'Стартер repair-code должен быть пошаговым псевдокодом, а не одной логической строкой. Сохрани тему, укажи в условии точный ожидаемый результат, добавь в стартер присваивания, условие если/то и вывод; внеси одну настоящую ошибку и назови конкретное исправление. Не используй Python/JavaScript и не заявляй о запуске.':
          issue===subjectExerciseKindMismatch?'Это write-code: попроси ученика самостоятельно составить новый алгоритм или выражение. Не проси исправлять чужой пример, не показывай решение в объяснении, оставь starter=null.':
          issue===subjectRepairTargetMismatch?'Это repair-code для исправления утверждения. В starter помести именно исходное ошибочное утверждение из условия; не заменяй его другим утверждением или алгоритмом. В объяснении укажи точное исправление.':
          issue===subjectRepairAlreadyCorrect?'Стартер уже соответствует условию. Внеси в него одну конкретную ошибку и объясни точное исправление; не утверждай, что исправление не требуется.':
          issue===subjectBooleanResultUnderspecified?'Добавь конкретные входные значения или полное выражение и оставь ключ только у вычисленного результата.':
          issue===subjectBooleanResultKeyMismatch?'Пересчитай выражение с учётом скобок и приоритета операций; отметь ровно один правильный результат.':
          issue===subjectBooleanPrecedenceMisclaimed?'Не объявляй корректное логическое выражение ошибочным из-за приоритета: И выполняется раньше ИЛИ. Перепиши find-error как вопрос с одним конкретным ложным равенством, вычисли все варианты и укажи ровно один неверный.':
          issue===subjectFindErrorMarksArithmeticOperation?'Все предложенные знаки являются арифметическими. Сохрани вопрос find-error, добавь ровно один неарифметический оператор, отметь только его и объясни разницу между вычислением и сравнением.':
          issue===subjectSingularChoiceHasMultipleKeys?'Условие сформулировано в единственном числе, а отмечено несколько ответов. Оставь ровно один верный ответ либо измени условие на множественный выбор, чтобы оно точно соответствовало ключам и пояснению.':
          issue===subjectChoiceContradictsTheory?'Не помечай как неверный факт из теории; исправь варианты и ключ, сохранив тип задания.':''].filter(Boolean).join(' ')
        :[duplicate?'This exercise prompt duplicates another. Rewrite it to check a different concrete case.':'',
          issue===subjectPseudocodeMissingStructure?'A repair-code starter must be actionable step-by-step pseudocode, not one Boolean expression. Keep the topic, state the exact expected result, include assignments, an if/then condition and output, and introduce one real defect with a precise fix. Do not use Python/JavaScript or claim execution.':
          issue===subjectExerciseKindMismatch?'This is write-code: ask the learner to compose a new algorithm or expression. Do not ask them to repair an existing example or reveal the solution in the explanation; keep starter=null.':
          issue===subjectRepairTargetMismatch?'This is repair-code for a statement. Put the exact incorrect statement named in the prompt in starter; do not replace it with a different statement or an unrelated algorithm. Explain the precise correction.':
          issue===subjectRepairAlreadyCorrect?'The starter already satisfies the task. Introduce one concrete defect and explain the exact fix; do not claim that no repair is needed.':
          issue===subjectBooleanResultUnderspecified?'Add concrete input values or a complete expression and key only the computed result.':
          issue===subjectBooleanResultKeyMismatch?'Recompute the expression with parentheses and operator precedence; key exactly one correct result.':
          issue===subjectBooleanPrecedenceMisclaimed?'Do not label a valid Boolean expression invalid because of precedence: AND is evaluated before OR. Rewrite this find-error task as one concrete false Boolean equality, evaluate every option, and key exactly one false equality.':
          issue===subjectFindErrorMarksArithmeticOperation?'All current choices are arithmetic operators. Keep find-error, add exactly one non-arithmetic operator, key only that choice, and explain the difference between calculation and comparison.':
          issue===subjectSingularChoiceHasMultipleKeys?'The prompt is singular but the key selects multiple answers. Keep exactly one correct answer, or make the prompt explicitly plural and align the explanation with the keys.':
          issue===subjectChoiceContradictsTheory?'Do not mark a fact stated in the theory as incorrect; fix the choices and key while preserving the exercise kind.':''].filter(Boolean).join(' ');
      const activityDraft={id:item.id,kind:item.kind,previous:item,reason};
      const response=await provider.respond({...context,activityDraft,recentExercises:recent.map(exercise=>({kind:exercise.kind,prompt:exercise.prompt}))},signal);
      const replacement=response?.activity;
      if(replacement?.id!==item.id||replacement.kind!==item.kind)throw new Error('Incorrect exercise correction');
      validateGeneratedActivity(replacement,{kind:'model-review-v1'});
      if(items.some((other,otherIndex)=>otherIndex!==index&&normalizePrompt(other.prompt)===normalizePrompt(replacement.prompt)))throw new Error(repeatedPromptMessage);
      assertRepairNeedsChange(replacement);
      assertSubjectActivity(replacement,subject,lesson.sections);
      assertNodeActivity(replacement,context.learningRequest.subject,context);
      assertActivityProse(replacement,activityOutputLines(checks,replacement.id),isZig(context.learningRequest.subject));
      if(response.verification!==null)throw new Error('Unexpected exercise verification');
      items[index]=replacement;
    }
    const revised=value?.lesson?{...value,lesson:{...lesson,practice:{...lesson.practice,activitySet:{...lesson.practice.activitySet,items}}}}:
      {...lesson,practice:{...lesson.practice,activitySet:{...lesson.practice.activitySet,items}}};
    return correctedMaterial(normalizeChecks(revised),context,provider,signal,execute,recoveryDepth+1);
  };
  try {
    output=normalizeChecks(expandCompactLesson(output,context));
    return checkedMaterial(output, context);
  }
  catch (problem) {
    if (context.lessonFormat !== 'activities-v2') throw problem;
    signal.throwIfAborted();
    const lesson=structuredClone(output?.lesson??output);
    const items=lesson?.practice?.activitySet?.items;
    const regenerate=async reason=>{
      if(recoveryDepth>0)throw problem;
      const replacement=await provider.respond({...context,correction:{reason}},signal);
      signal.throwIfAborted();
      try{return checkedMaterial(normalizeChecks(replacement),context)}catch(error){
        if(![repeatedPromptMessage,subjectPseudocodeMissingStructure,subjectRepairAlreadyCorrect,subjectRepairTargetMismatch,subjectExerciseKindMismatch,subjectBooleanResultUnderspecified,subjectBooleanResultKeyMismatch,subjectBooleanPrecedenceMisclaimed,subjectFindErrorMarksArithmeticOperation,subjectSingularChoiceHasMultipleKeys,subjectChoiceContradictsTheory].includes(error.message))throw error;
        const repaired=await repairRepeatedSubjectPrompts(normalizeChecks(replacement));
        if(repaired)return repaired;
        throw error;
      }
    };
    if(problem.message.includes('sources.fields-or-url'))
      return regenerate('The lesson has an invalid or placeholder source URL. Return the complete lesson again with sources=[] unless you know an exact real HTTPS reference. Recheck every exercise answer and keep the five distinct kinds.');
    const theoretical = lesson?.practice?.kind === 'unavailable';
    const requiredKinds = theoretical ? ['single-choice','multiple-choice'] : ['single-choice','multiple-choice','find-error','repair-code','write-code'];
    const allowedKinds = theoretical ? ['single-choice','multiple-choice','find-error'] : requiredKinds;
    if (theoretical && Array.isArray(items) && items.length >= 10 && items.length <= 15 && recoveryDepth === 0) {
      const invalid = items.map((item,index)=>!allowedKinds.includes(item?.kind)?index:-1).filter(index=>index>=0);
      const missing = requiredKinds.filter(kind => !items.some(item => item.kind === kind));
      if (invalid.length || missing.length) {
        const indices = [...new Set([...invalid,...missing.map((_,index)=>items.length-1-index)])];
        for (const index of indices) {
        const original = items[index];
        const kind = missing.shift() ?? 'single-choice';
        const response = await provider.respond({...context,activityDraft:{id:original.id,kind,previous:original,reason:'Replace only this exercise with a conceptual question grounded in the lesson theory. Preserve its ID; use no code writing.'},recentExercises:items.filter((_,i)=>i!==index).map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
        signal.throwIfAborted();
        if (response?.activity?.id !== original.id || response.activity.kind !== kind || response.verification !== null) throw problem;
        validateGeneratedActivity(response.activity,{kind:'model-review-v1'});
        items[index]=response.activity;
        }
        const revised=output?.lesson?{...output,lesson:{...lesson,practice:{...lesson.practice,activitySet:{...lesson.practice.activitySet,items}}}}:{...lesson,practice:{...lesson.practice,activitySet:{...lesson.practice.activitySet,items}}};
        return correctedMaterial(normalizeChecks(revised),context,provider,signal,execute,recoveryDepth+1);
      }
    }
    if (!Array.isArray(items) || items.length < 5 || items.length > 15 ||
      items.some(item => !allowedKinds.includes(item?.kind)) ||
      !requiredKinds.every(kind => items.some(item => item.kind === kind))) {
      if(Object.hasOwn(output??{},'compactLesson'))return regenerate('The compact lesson could not be read. Regenerate the theory and all exercises using the requested schema.');
      if(!Object.hasOwn(output??{},'lesson')&&!Object.hasOwn(output??{},'practice'))throw problem;
      return regenerate(theoretical ? 'Return a theoretical lesson with 10–15 varied choice and analysis exercises, without code-writing tasks.' : 'Return a complete lesson with 10–15 exercises, including all five required kinds.');
    }
    const checksByActivity = lesson.practice.verification?.checks;
    const zig = isZig(context.learningRequest.subject);
    const subject = subjectQuality(context.learningRequest,lesson.sections);
    if((subject || context.learningRequest.subject.kind === 'language') && !context.runtimeLanguage &&
      !checksByActivity && problem.message===repeatedPromptMessage){
      const normalizePrompt=value=>String(value??'').toLowerCase().replace(/\s+/gu,' ').trim();
      const seen=new Set(),duplicates=[];
      for(const [index,item] of items.entries()){
        const key=normalizePrompt(item.prompt);
        if(seen.has(key))duplicates.push(index);else seen.add(key);
      }
      // Bound the additional model calls for a lesson without a runtime.
      if (duplicates.length > 2 && !subject) return regenerate('Use a different concrete situation and a unique prompt for each exercise. Do not repeat prompts even when options differ.');
      if(duplicates.length){
      for(const index of duplicates){
          signal.throwIfAborted();
        const item=items[index],recent=items.filter((_,other)=>other!==index);
        let previous=item,replacement;
        const duplicatePrompt=recent.find(other=>normalizePrompt(other.prompt)===normalizePrompt(item.prompt))?.prompt;
        for(let attempt=0;attempt<2;attempt++){
          const activityDraft={id:item.id,kind:item.kind,previous,reason:context.learningRequest.locale==='ru'
            ? 'Условие этого задания дословно повторяет другое в том же уроке. Перепиши только это задание, сохрани его вид и цель, но проверь другую конкретную ситуацию или входные значения. Условие должно быть уникальным среди заданий урока; не меняй только заголовок или числа, если вопрос по сути остался тем же.'
            : 'This exercise prompt duplicates another in the same lesson. Rewrite only this exercise, preserving its kind and learning goal while checking a different concrete case or input. Its prompt must be unique within the lesson; do not only change the title or numbers if the question remains equivalent.'};
          if(attempt>0){
            activityDraft.previous=previous;
            activityDraft.reason=context.learningRequest.locale==='ru'
              ?`Предыдущая правка всё ещё повторяет условие «${duplicatePrompt}». Сохрани вид задания и его цель, но выбери другую проверяемую ситуацию; ответ должен заметно отличаться по смыслу.`
              :`The previous correction still repeats “${duplicatePrompt}”. Keep the exercise kind and goal, but use a different checkable situation with a meaningfully different prompt.`;
          }
          const response=await provider.respond({...context,activityDraft,recentExercises:recent.map(exercise=>({kind:exercise.kind,prompt:exercise.prompt}))},signal);
          replacement=response?.activity;
          if(replacement?.id!==item.id||replacement.kind!==item.kind)throw new Error('Incorrect exercise correction');
          validateGeneratedActivity(replacement,{kind:'model-review-v1'});
          const key=normalizePrompt(replacement.prompt);
          if(items.some((other,otherIndex)=>otherIndex!==index&&normalizePrompt(other.prompt)===key)){
            previous=replacement;
            if(attempt===0)continue;
            throw new Error(repeatedPromptMessage);
          }
          assertRepairNeedsChange(replacement);
          assertSubjectActivity(replacement,subject,lesson.sections);
          assertNodeActivity(replacement,context.learningRequest.subject,context);
          assertActivityProse(replacement,activityOutputLines(checksByActivity,replacement.id),zig);
          if(response.verification!==null)throw new Error('Unexpected exercise verification');
          items[index]=replacement;
          break;
        }
      }
        lesson.practice.activitySet={...lesson.practice.activitySet,items};
        const revised=output?.lesson?{...output,lesson}:lesson;
        return checkedMaterial(normalizeChecks(revised),context);
      }
    }
    if (subject) {
      try { assertSubjectTheory(lesson,subject); }
      catch(error) {
        if ([subjectRuntimeClaim,unexpectedPython,unexpectedJavaScript].includes(error.message)) {
          const languageRule=error.message===unexpectedPython
            ? 'A theory example used Python even though the learner requested a subject, not Python.'
            : error.message===unexpectedJavaScript
              ? 'A theory example used JavaScript even though the learner requested a subject, not JavaScript.'
              : 'A subject activity incorrectly included runtime verification.';
          return regenerate(languageRule+' Remove executable code from theory examples. Use concise subject notation or language-independent pseudocode with words such as “if/then” expressed in the learner’s locale; a pseudocode label does not make Python or JavaScript syntax acceptable. Keep executable examples only when the learning request names that language. Do not claim examples were run.');
        }
        throw problem;
      }
    }
    if(isNodeLanguage(context.learningRequest.subject)){
      try{assertNodeTheoryExamples(lesson,context.learningRequest.subject);}
      catch(error){
        if(error.message===nodeBrowserExample)return regenerate('A JavaScript theory example uses browser-only DOM APIs that are unavailable in the Node.js executor. Keep the browser concept in prose, but make runnable examples use a plain function, sample data and a direct call. Do not use document, window, querySelector, getElementById, createElement or addEventListener.');
        throw problem;
      }
    }
    const issues=items.map(item=>{
      try {
        validateGeneratedActivity(item,{kind:'model-review-v1'});
        assertRepairNeedsChange(item);
        assertSubjectActivity(item,subject,lesson.sections);
        assertNodeActivity(item,context.learningRequest.subject,context);
        if (context.lessonTransport !== 'grounded-v1') assertActivityProse(item, activityOutputLines(checksByActivity, item.id), zig, context.learningRequest.locale);
        if(context.runtimeLanguage&&['write-code','repair-code'].includes(item.kind)){
          const matches=Array.isArray(checksByActivity) ? checksByActivity.filter(check=>check?.activityId===item.id) : [];
          if(matches?.length!==1)throw new Error('Missing or duplicate runtime test');
          validateRuntimeExercise(matches[0],[item.id]);
          assertWriteSolutionHidden(item,matches[0]);
        }
        return null;
      }catch(error){return error.message;}
    });
    const duplicateIds=new Set(items.map(item=>item.id)).size!==items.length;
    if(duplicateIds||issues.every(issue=>issue===null)){
      // Replacing individual exercises cannot repair theory, metadata or lesson-wide consistency.
      const reason=duplicateIds
        ? 'Exercise IDs must be unique across the lesson.'
        : problem.message===nodeBrowserGoalMismatch
          ? 'This is a browser DOM/events lesson, but the exercises test generic console output. Keep DOM/events in the theory and teach them with a Node.js-safe plain object: represent a DOM element with fields such as id/textContent, or represent an event with a type field. Make at least one exercise read or change that field, include a concrete call, and keep all five exercise kinds. Do not use document/window or claim Node.js has a browser DOM.'
        : problem.message===repeatedTheory
          ? 'The theory sections repeat one fact. Regenerate the complete lesson and teach a genuinely different concept in each section. New titles, synonyms or an extra sentence do not make a paraphrase distinct.'
        : [mixedProse, invalidZigExample, missingZigStd, incompleteZigExample, repeatedZigTheory].includes(problem.message) ? problem.message + '. Correct the examples and accompanying theory.'
        : 'The complete lesson failed validation. Check theory, metadata and repetition against previous topics as well as the exercise set.';
      return regenerate(reason);
    }
    const fixed=[],checks=[];
    const booleanPractice=subject&&repairRepeatedBooleanPractice(items,lesson.sections,context.learningRequest);
    const namedChoiceRepair = zig || (provider.engine==='cloudflare' && context.learningRequest.subject.kind==='language') || (context.runtimeLanguage && !usesCompactLesson(context));
    const repeatedFind = execute && provider.engine === 'embedded' && !usesCompactLesson(context) &&
      ['javascript', 'typescript'].includes(context.runtimeLanguage)
      ? items.findIndex((item,index)=>item.kind==='find-error' && issues[index]?.endsWith('duplicate options')) : -1;
    const replacementIndices = repeatedFind < 0 ? [] : [
      items.findIndex(item=>item.kind==='single-choice'), items.findIndex(item=>item.kind==='multiple-choice'), repeatedFind,
    ];
    for(const [index,item] of items.entries()){
      signal.throwIfAborted();
      if(booleanPractice?.has(item)){
        fixed.push(booleanPractice.get(item));
        continue;
      }
      if(replacementIndices.includes(index)){
        fixed.push(item);
        continue;
      }
      if(issues[index]===null){
        fixed.push(item);
        if(context.runtimeLanguage&&['write-code','repair-code'].includes(item.kind))checks.push(lesson.practice.verification.checks.find(check=>check.activityId===item.id));
        continue;
      }
      const booleanRepair=subject&&repairBooleanFindError(item,issues[index],context.learningRequest.locale);
      if(booleanRepair){
        fixed.push(booleanRepair);
        continue;
      }
      if(subject?.restrictPython&&issues[index]===subjectRepairAlreadyCorrect){
        const deterministic=makeSubjectSumRepairIncorrect(item,context.learningRequest.locale);
        if(deterministic){fixed.push(deterministic);continue;}
      }
      if(issues[index]===disclosedWriteSolution){
        const verification=lesson.practice.verification.checks.find(check=>check.activityId===item.id);
        fixed.push(await repairWritePrompt(item,verification,context,provider,signal));
        checks.push(verification);
        continue;
      }
      if(repairNegative&&issues[index]===repairAlreadyCorrect&&Array.isArray(checksByActivity)){
        const verification=checksByActivity.find(check=>check?.activityId===item.id);
        const eventTask=nodeEventTaskFor(item,verification,context);
        if(eventTask){
          const repaired=await repairNodeEventActivity(item,verification,context,provider,execute,signal,eventTask,true);
          fixed.push(repaired.activity);checks.push(repaired.verification);
          continue;
        }
      }
      const activityDraft={id:item.id,kind:item.kind,previous:item,reason:issues[index]};
      if(issues[index]===untranslatedProse){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ?'Перепиши только это задание по-русски. Переведи условие, варианты и объяснение. Сохрани код, значения и точный вывод.'
          :'Rewrite only this exercise in English, preserving code, literal values and exact output.';
      }
      if(issues[index]===subjectExerciseKindMismatch){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ?'Сохрани тип write-code. Попроси ученика составить новый алгоритм или выражение, а не исправлять уже написанный пример. Не раскрывай ответ в объяснении; starter=null.'
          :'Keep the write-code kind. Ask the learner to compose a new algorithm or expression, not repair an existing example. Do not reveal the answer in the explanation; starter=null.';
      }
      if(issues[index]===subjectRepairTargetMismatch){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ?'Сохрани тип repair-code и текст условия. Starter должен содержать именно цитируемое ошибочное утверждение из условия, не алгоритм на другую тему. Объясни точное исправление.'
          :'Keep the repair-code kind and prompt. Starter must contain the exact quoted incorrect statement from the prompt, not an unrelated algorithm. Explain the precise correction.';
      }
      if(issues[index]===subjectChoiceContradictsTheory){
        const option=item.options?.find((option,index)=>!item.answers.includes(index)&&lesson.sections.some(section=>String(section?.body??'').toLocaleLowerCase().includes(String(option).toLocaleLowerCase())));
        const evidence=option?lesson.sections.map(section=>String(section?.body??'')).find(body=>body.toLocaleLowerCase().includes(String(option).toLocaleLowerCase()))?.slice(0,240):'';
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? item.kind==='single-choice'
            ? `Вопрос допускает ровно один правильный ответ. Теория прямо подтверждает этот вариант, отмеченный неверным: «${evidence}». Не добавляй второй правильный ответ. Замени этот вариант на явно неверное утверждение, сохранив один правильный ответ и вид упражнения.`
            : `Вариант, помеченный неверным, прямо подтверждён теорией: «${evidence}». Сохрани тип упражнения; включи подтверждённый факт в правильные ответы либо замени вариант на однозначно неверный факт, не противоречащий теории.`
          : item.kind==='single-choice'
            ? `This question must have exactly one correct answer. Theory directly supports the option marked incorrect: “${evidence}”. Do not add a second correct answer. Replace that option with an unambiguously false statement, preserving one correct answer and the exercise kind.`
            : `An option marked incorrect is directly supported by the theory: “${evidence}”. Keep the exercise kind; include the supported fact among correct answers or replace the option with an unambiguously false fact that does not contradict the theory.`;
      }
      if(issues[index]===subjectBooleanResultUnderspecified){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Условие просит вычислить результат И/ИЛИ, но не задаёт входные значения. Сохрани тему и тип задания; укажи конкретные значения обоих входов либо явное выражение, затем вычисли ровно один правильный результат. Не спрашивай о результате без входных данных.'
          : 'The prompt asks for an AND/OR result but gives no input values. Keep the topic and exercise kind; specify both concrete inputs or an explicit expression, then key exactly one correct result. Do not ask for a result without inputs.';
      }
      if(issues[index]===subjectBooleanResultKeyMismatch){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ?'В условии есть все значения, но ключ не совпадает с вычисленным результатом. Вычисли всё выражение с учётом скобок и приоритета НЕ, И, ИЛИ; сохрани тип задания и отметь ровно один вариант, равный результату.'
          :'The prompt contains the inputs, but the key does not match the result. Evaluate the full expression with parentheses and NOT/AND/OR precedence; preserve the exercise kind and key exactly one option matching the result.';
      }
      if(subject?.restrictPython&&issues[index]===unexpectedPython){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'В запросе указан предмет, а не Python. Сохрани смысл задания, перепиши фрагмент как независимый от языка псевдокод и явно добавь слово «Псевдокод» в заголовок или условие. Не используй print(...), if/else с двоеточиями, def, range, True, False или None. Не утверждай, что пример запускался.'
          : 'The request is for a non-language subject, not Python. Keep the exercise goal, rewrite the snippet as language-independent pseudocode, and explicitly put “Pseudocode” in its title or prompt. Do not use print(...), if/else with colons, def, range, True, False or None. Do not claim the example was executed.';
      }
      if(issues[index]===subjectNegationMarkedInvalid){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Отрицание «НЕ A» — допустимая логическая операция, поэтому не объявляй его ошибкой. Сохрани find-error, но задай вопрос о ложном равенстве логических значений. Дай три явных равенства с И, ИЛИ или НЕ; вычисли каждое и отметь ровно одно ложное. Объяснение должно показать вычисление.'
          : 'Negation “NOT A” is a valid logical operation, so do not label it an error. Keep find-error, but ask for a false equality of Boolean values. Give three explicit equalities using AND, OR or NOT; evaluate each and mark exactly one false equality. Explain the evaluation.';
      }
      if(issues[index]===subjectBooleanPrecedenceMisclaimed){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Не объявляй корректное логическое выражение ошибочным из-за приоритета: И выполняется раньше ИЛИ. Перепиши find-error как вопрос с одним конкретным ложным равенством, вычисли все варианты и укажи ровно один неверный.'
          : 'Do not label a valid Boolean expression invalid because of precedence: AND is evaluated before OR. Rewrite this find-error task as one concrete false Boolean equality, evaluate every option, and key exactly one false equality.';
      }
      if(issues[index]===subjectFindErrorMarksArithmeticOperation){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Все предложенные знаки являются арифметическими. Сохрани вопрос find-error, добавь ровно один неарифметический оператор, отметь только его и объясни разницу между вычислением и сравнением.'
          : 'All current choices are arithmetic operators. Keep find-error, add exactly one non-arithmetic operator, key only that choice, and explain the difference between calculation and comparison.';
      }
      if(issues[index]===subjectSingularChoiceHasMultipleKeys){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Условие спрашивает «какой один», а в answers отмечено несколько пунктов. Для единственного числа оставь ровно один правильный ответ и согласуй объяснение. Если верных ответов несколько, перепиши условие во множественном числе.'
          : 'The prompt asks which single answer, but answers marks multiple options. For a singular question keep exactly one correct answer and align the explanation. If several answers are correct, rewrite the prompt in plural.';
      }
      if(issues[index]===subjectRecursiveMarkedSequential){
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Объяснение говорит, что алгоритм выполняется без ветвлений и циклов, но ключ также отмечает рекурсивный вариант. Рекурсия не означает последовательный алгоритм. Сохрани смысл урока, замени этот вариант на однозначно последовательный либо убери его из answers, затем согласуй вопрос и объяснение.'
          : 'The explanation defines sequential execution as having no branches or loops, but the key also selects a recursive algorithm. Recursion does not mean sequential. Keep the lesson goal, replace that option with an unambiguously sequential one or remove it from answers, then align the prompt and explanation.';
      }
      if(issues[index]===repairAlreadyCorrect&&item.kind==='repair-code'&&!repairNegative){
        activityDraft.previous={id:item.id,kind:item.kind,title:item.title,prompt:item.prompt};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Пояснение сообщает, что стартовый псевдокод уже правильный. Создай действительно испорченный стартер для того же результата: он должен отличаться ровно одним понятным условием или действием. Укажи целевой результат и объясни конкретное исправление. Не называй готовое решение ошибочным.'
          : 'The explanation says the starter pseudocode is already correct. Create a genuinely incorrect starter for the same result, changing one clear condition or action. State the target result and explain the specific repair. Do not label a correct solution as broken.';
      }
      if(subject?.restrictJavaScript&&issues[index]===unexpectedJavaScript){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Запрошен предметный урок, а не JavaScript. Сохрани смысл задания, перепиши фрагмент как независимый от языка псевдокод и явно добавь слово «Псевдокод» в заголовок или условие. Не используй console.log, const/let, стрелочные функции, фигурные скобки или DOM. Не утверждай, что пример запускался.'
          : 'The request is for a subject lesson, not JavaScript. Keep the exercise goal, rewrite the snippet as language-independent pseudocode, and explicitly put “Pseudocode” in its title or prompt. Do not use console.log, const/let, arrow functions, braces or the DOM. Do not claim the example was executed.';
      }
      if(subject?.restrictPython&&item.kind==='repair-code'&&issues[index]===repairAlreadyCorrect){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Стартовый код уже объявлен правильным, исправлять нечего. Сохрани тему и цель, но создай настоящий ремонт: короткий языконезависимый псевдокод с конкретной ошибкой. Назови ожидаемое поведение; не используй синтаксис Python/JavaScript и не утверждай, что код запускался.'
          : 'The starter was identified as already correct, so there is nothing to repair. Keep the topic and goal, but create a genuine repair task: short language-independent pseudocode with a concrete defect. State the expected behavior; do not use Python/JavaScript syntax or claim the code was executed.';
      }
      if([subjectPseudocodeMissingStructure,subjectWriteTaskNotAlgorithmic].includes(issues[index])){
        const {id,kind,title,prompt,explanation,options,answers,starter}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers,starter};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Предыдущее задание просит прозу вместо алгоритма. Сохрани тему; сформулируй конкретную вычислимую цель и попроси записать или исправить короткий псевдокод. Для исправления дай структурный псевдокод с настоящей ошибкой, а не словесное утверждение. Не вставляй код конкретного языка и не утверждай, что материал запускался.'
          : 'The rejected task asks for prose instead of an algorithm. Keep the topic; state a concrete computable goal and ask for short pseudocode to be written or repaired. For a repair, provide structured pseudocode with a real defect, not a verbal claim. Do not insert a specific programming language or claim the material was executed.';
      }
      if(subject?.restrictPython&&issues[index]===subjectRepairAlreadyCorrect){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Стартовый псевдокод уже выполняет условие задания, поэтому исправлять нечего. Сохрани тему и ожидаемый результат, но внеси в стартер одну конкретную ошибку: неверное сравнение, значение или действие. В объяснении назови именно нужное исправление. Не вставляй код конкретного языка.'
          : 'The starter already satisfies the task, so there is nothing to repair. Keep the topic and expected result, but introduce one concrete defect: a wrong comparison, value or action. Name the exact required fix in the explanation. Do not insert a programming-language snippet.';
      }
      if(item.kind==='find-error'&&issues[index]===falseError){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Ответ и объяснение противоречат друг другу: выбранная подпись указывает на ошибку, а объяснение утверждает, что ошибки нет. Сохрани тему и перепиши только это упражнение: укажи ровно один действительно ошибочный вариант, выбери именно его в answers и объясни конкретную ошибку в нём. Остальные варианты должны быть корректными; не описывай другой фрагмент и не противоречь своему ответу.'
          : 'The answer and explanation contradict each other: the selected label says there is an error, while the explanation says there is no error. Keep the topic and rewrite only this exercise: identify exactly one genuinely incorrect option, select that same option in answers, and explain its concrete defect. The other options must be correct; do not describe a different snippet or contradict the answer.';
      }
      if(issues[index]===nodeBrowserExample){
        const {id,kind,title,prompt,explanation,options,answers}=item;
        activityDraft.previous={id,kind,title,prompt,explanation,options,answers};
        activityDraft.reason=context.learningRequest.locale==='ru'
          ? 'Этот пример запускается в Node.js, где нет браузерного DOM. Сохрани цель про браузерные события, но перепиши упражнение как обычную JavaScript-функцию с тестовым объектом события и прямым вызовом. Не используй document, window, querySelector, getElementById, createElement или addEventListener.'
          : 'This example runs in Node.js, which has no browser DOM. Keep the browser-event learning goal, but rewrite the exercise as a plain JavaScript function with a sample event object and a direct call. Do not use document, window, querySelector, getElementById, createElement or addEventListener.';
      }
      const freshPythonRepair=repairNegative&&context.runtimeLanguage==='python'&&issues[index]===repairAlreadyCorrect;
      if(freshPythonRepair){
        delete activityDraft.previous;
        activityDraft.reason += '. Create a fresh repair for this lesson. Choose a different expected result from the writing task. State it exactly in the prompt. The starter must not produce that result. Explain the specific change that is needed.';
      }
      if (item.kind === 'repair-code' && ['javascript', 'typescript'].includes(context.runtimeLanguage) &&
        /\b(?:document|window)\s*(?:\?\.|\.|\[)/.test(item.starter ?? '')) {
        activityDraft.previous = {prompt:item.prompt};
        activityDraft.reason += ' A browser global is not available in Node.js. Rebuild the task using a plain object and a concrete call with sample data.';
      }
      if(!/^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$/.test(activityDraft.id))activityDraft.id='exercise-'+(index+1);
      const roles = namedChoiceRepair && issues[index].endsWith('duplicate options') && choiceReplacementRoles[item.kind];
      if (roles) activityDraft.useChoiceRoles = true;
      const recent=freshPythonRepair?[...fixed.filter(item=>item.kind!=='write-code'),...items.filter(item=>item.kind==='write-code')]:fixed;
      let response=await provider.respond({...context,activityDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
      let activity = response?.activity;
      if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect exercise correction');
      if (roles) {
        const { id, kind, title, prompt, explanation, ...options } = activity;
        if (Object.keys(options).length !== roles.length || !roles.every(role => Object.hasOwn(options, role))) {
          throw new Error('Invalid named choices');
        }
        const correct = roles.flatMap((role, index) => role === 'broken' || role.startsWith('correct') ? [index] : []);
        activity = { id, kind, title, prompt, explanation, starter: null, ...shuffleChoices(roles.map(role => options[role]), correct) };
      }
      validateGeneratedActivity(activity,{kind:'model-review-v1'});
      if(item.kind==='repair-code'){
        try{assertRepairNeedsChange(activity)}catch(error){
          if(error.message!==repairAlreadyCorrect)throw error;
          const retryDraft={...activityDraft,previous:{id:activity.id,kind:activity.kind,title:activity.title,prompt:activity.prompt,explanation:activity.explanation,options:activity.options,answers:activity.answers},reason:context.learningRequest.locale==='ru'
            ? 'Предыдущая замена опять говорит, что исправление не нужно. Стартер обязан содержать реальную ошибку. Сохрани точную цель из условия, измени одно конкретное действие так, чтобы стартер дал неверный результат, и объясни именно это исправление. Не утверждай, что стартер уже верен.'
            : 'The previous replacement again says no repair is needed. The starter must contain a real defect. Keep the exact goal from the prompt, change one concrete action so the starter gives the wrong result, and explain that specific repair. Do not claim the starter is already correct.'};
          response=await provider.respond({...context,activityDraft:retryDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
          activity=response?.activity;
          if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect second repair correction');
          validateGeneratedActivity(activity,{kind:'model-review-v1'});
          assertRepairNeedsChange(activity);
        }
      }
      if(subject&&['single-choice','multiple-choice','find-error'].includes(activity.kind)){
        try{assertSubjectActivity(activity,subject,lesson.sections)}catch(error){
          if([subjectBooleanResultUnderspecified,subjectBooleanResultKeyMismatch].includes(error.message)){
            const retryDraft={...activityDraft,previous:activity,reason:context.learningRequest.locale==='ru'
              ? error.message===subjectBooleanResultUnderspecified
                ? 'Уточнение: предыдущий вариант всё ещё не задаёт входы для логической операции. В условии обязательно покажи значения A и B (например, A=ИСТИНА, B=ЛОЖЬ) или целое выражение И/ИЛИ. Варианты должны содержать истинный вычисленный результат и отвлекающие значения, ключ — только правильный индекс.'
                : 'Уточнение: входные данные уже заданы. Вычисли полное выражение с учётом скобок и приоритета НЕ, И, ИЛИ; оставь в ключе ровно индекс варианта с полученным результатом.'
              : error.message===subjectBooleanResultUnderspecified
                ? 'Clarification: the previous item still omits the Boolean inputs. Include concrete values for A and B or a complete AND/OR expression. Provide the computed result and distractors; key only the correct index.'
                : 'Clarification: inputs are already present. Evaluate the full expression with parentheses and NOT/AND/OR precedence; key exactly the option with the computed result.'};
            response=await provider.respond({...context,activityDraft:retryDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
            activity=response?.activity;
            if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect second exercise correction');
            validateGeneratedActivity(activity,{kind:'model-review-v1'});
            assertSubjectActivity(activity,subject,lesson.sections);
          }else
          if(error.message!==subjectChoiceContradictsTheory)throw error;
          else {
          const retryDraft={...activityDraft,previous:activity,reason:context.learningRequest.locale==='ru'
            ? `Предыдущая замена всё ещё помечает как неверный факт, который прямо сказан в теории. Составь новые варианты только из этой теории. Для вопроса с одним ответом оставь ровно один верный вариант; остальные должны быть явно ложными и не повторять факты из теории. Ответ и объяснение должны указывать на тот же вариант. Теория: ${lesson.sections.map(section=>section.body).join(' ').slice(0,900)}`
            : `The previous replacement still marks a fact stated directly in the theory as incorrect. Build new choices using only this theory. For a single-choice question keep exactly one true option; make every other option clearly false and do not repeat facts from the theory as false. The answer key and explanation must identify the same option. Theory: ${lesson.sections.map(section=>section.body).join(' ').slice(0,900)}`};
          response=await provider.respond({...context,activityDraft:retryDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
          activity=response?.activity;
          if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect second exercise correction');
          validateGeneratedActivity(activity,{kind:'model-review-v1'});
          try{assertSubjectActivity(activity,subject,lesson.sections)}catch(retryError){
            if(retryError.message!==subjectChoiceContradictsTheory)throw retryError;
            const fallback=makeTheoryQuoteChoice(activity,lesson.sections,context.learningRequest.locale);
            if(!fallback)throw retryError;
            validateGeneratedActivity(fallback,{kind:'model-review-v1'});
            assertSubjectActivity(fallback,subject,lesson.sections);
            activity=fallback;
          }
          }
        }
      }
      if(subject?.restrictPython&&activity.kind==='repair-code'){
        try{assertSubjectActivity(activity,subject,lesson.sections);}
        catch(error){
          if(error.message===subjectPseudocodeMissingStructure){
            const retryDraft={...activityDraft,previous:{id:activity.id,kind:activity.kind,title:activity.title,prompt:activity.prompt,explanation:activity.explanation,options:activity.options,answers:activity.answers,starter:activity.starter},reason:context.learningRequest.locale==='ru'
              ? 'Предыдущая замена всё ещё является описанием, а не выполнимым по шагам псевдокодом. Сохрани тему и тип «исправь код». В starter дай 3–6 отдельных строк на русском: «НАЧАЛО», затем ввод или присваивание, строку «ЕСЛИ ... ТО» с конкретным сравнением, строки «ВЫВЕСТИ» для результата, затем «КОНЕЦ». Оставь одну настоящую ошибку в условии или действии и объясни точное исправление. Не пиши объяснение вместо шагов, не используй синтаксис Python или JavaScript и не называй псевдокод исполненным.'
              : 'The previous replacement is still prose rather than actionable step-by-step pseudocode. Keep the topic and repair-code kind. In starter, give 3–6 separate lines in English: START, then input or assignment, an IF ... THEN line with a concrete comparison, OUTPUT lines for the result, then END. Leave one real defect in the condition or action and explain the exact fix. Do not put an explanation in place of steps, use Python or JavaScript syntax, or claim execution.'};
            response=await provider.respond({...context,activityDraft:retryDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
            activity=response?.activity;
            if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect second pseudocode correction');
            validateGeneratedActivity(activity,{kind:'model-review-v1'});
            assertSubjectActivity(activity,subject,lesson.sections);
          }else{
          if(error.message!==subjectRepairAlreadyCorrect)throw error;
          const corrected=makeSubjectIntervalRepairIncorrect(activity,context.learningRequest.locale)??makeSubjectParityRepairIncorrect(activity,context.learningRequest.locale)??makeSubjectConditionRepairIncorrect(activity,context.learningRequest.locale)??makeSubjectSumRepairIncorrect(activity,context.learningRequest.locale);
          if(corrected){activity=corrected;assertSubjectActivity(activity,subject,lesson.sections);}
          else{
            const retryDraft={...activityDraft,previous:activity,reason:context.learningRequest.locale==='ru'
              ?'Эта замена всё ещё утверждает, что задание уже корректно. Сохрани вычислимую цель задания, но внеси одну конкретную ошибку в стартер. Объясни точный неверный знак, значение или шаг и требуемое исправление. Не называй стартер правильным и не добавляй посторонние требования.'
              :'This replacement still says the task is already correct. Keep the task goal, but introduce one concrete defect in the starter. Explain the exact wrong operator, value or step and the required fix. Do not call the starter correct or add unrelated requirements.'};
            response=await provider.respond({...context,activityDraft:retryDraft,recentExercises:recent.map(item=>({kind:item.kind,prompt:item.prompt}))},signal);
            activity=response?.activity;
            if(activity?.id!==activityDraft.id||activity.kind!==item.kind)throw new Error('Incorrect second subject repair correction');
            validateGeneratedActivity(activity,{kind:'model-review-v1'});
            assertSubjectActivity(activity,subject,lesson.sections);
          }
          }
        }
      }
      if(subject?.restrictPython&&activity.kind==='repair-code')activity=makeSubjectParityRepairIncorrect(activity,context.learningRequest.locale)??makeSubjectConditionRepairIncorrect(activity,context.learningRequest.locale)??activity;
      fixed.push(activity);
      if(['write-code','repair-code'].includes(item.kind)&&context.runtimeLanguage){
        if(response.verification?.activityId!==activityDraft.id)throw new Error('Missing corrected runtime test');
        const verification = repairNegative ? withIndependentNegativeProbe(response.verification,context.runtimeLanguage) : response.verification;
        validateRuntimeExercise(verification,[activityDraft.id]);
        if(freshPythonRepair&&Array.isArray(checksByActivity)&&items.some(other=>other.kind==='write-code'&&checksByActivity.some(check=>
          check?.activityId===other.id&&Array.isArray(check.tests)&&JSON.stringify(check.tests.map(test=>test?.stdout))===JSON.stringify(verification.tests.map(test=>test.stdout)))))throw new Error('Corrected repair repeats the writing goal');
        checks.push(verification);
      }else if(response.verification!==null)throw new Error('Unexpected exercise verification');
    }
    if (repeatedFind >= 0) {
      const writeIds = new Set(fixed.filter(item=>item.kind==='write-code').map(item=>item.id));
      const examples = Array.isArray(lesson.sections) ? lesson.sections.map(section=>section?.example).filter(Boolean) : [];
      const choices = await generateNodeChoiceCorrections(context,provider,execute,signal,checks.filter(check=>writeIds.has(check.activityId)),[...new Set([...examples,...items[repeatedFind].options])]);
      for (const index of replacementIndices) {
        const {id,kind} = fixed[index];
        fixed[index] = {id,kind,starter:null,...choices[kind]};
      }
    }
    lesson.practice.activitySet={version:1,items:fixed};
    if(context.runtimeLanguage)lesson.practice.verification={language:context.runtimeLanguage,checks};
    signal.throwIfAborted();
    return checkedMaterial({lesson}, context);
  }
}
