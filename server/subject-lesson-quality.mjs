
import {shuffleChoices} from './compact-lesson.mjs';
import {booleanEqualityTask} from './boolean-review.mjs';

const atom = '(?:(?:не|not)\\s+)*(?:истина|ложь|true|false)';
const booleanClaim = new RegExp('^('+atom+')(?:\\s+(или|и|and|or)\\s+('+atom+'))?\\s*=\\s*('+atom+')$','iu');
const booleanConnective = '\\s+(?:и|или|and|or)\\s+';
const booleanVariablePair = '\\(\\s*[a-z][0-9]*'+booleanConnective+'[a-z][0-9]*\\s*\\)';
const standaloneBooleanQuestion = new RegExp('^(?:найди(?:те)? ошибку в следующем выражении|find the error in the following expression):\\s*'+
  '('+booleanVariablePair+'(?:'+booleanConnective+booleanVariablePair+')*)[.!?]?$', 'iu');
const noExpressionError = /^(?:нет ошибок|без ошибок|no errors?|there is no error)[.!]?$/iu;
const pythonSource = /\bprint\s*\(|(?:^|\n)\s*(?:def\s+\w+\s*\(|for\s+\w+\s+in\s+range\s*\(|(?:if|elif|while)\s+[^:\n]+:\s*(?:print|return|pass|break|continue)\b)|\belse\s*:\s*(?:print|return|pass|break|continue)\b|\b(?:True|False|None)\b/m;
const javascriptSource = /\bconsole\s*\.\s*(?:log|error|warn|info)\s*\(|\b(?:document|window)\s*(?:\.|\[)|\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=|\bfunction\s+[A-Za-z_$][\w$]*\s*\(|=>|^\s*if\s*\([^\n)]*\)\s*\{/m;
const pseudocodeLabel = /псевдокод|\bpseudocode\b/iu;
const pythonName = /\bpython\b|пайтон/iu;
const javascriptName = /\b(?:javascript|typescript|js|ts)\b|яваскрипт|тайпскрипт/iu;
const noProgramming = /без (?:языка программирования|программирования|написания кода)|\bwithout (?:a programming language|programming|writing code)\b/iu;
const programWording = /программ(?:у|ы|е|ой)|\b(?:program|code)\b|(?:^|[^\p{L}])код(?:а|е|ом)?(?!\p{L})/iu;

export const unexpectedPython = 'Subject example introduces Python without request or pseudocode notation';
export const unexpectedJavaScript = 'Subject example introduces JavaScript without request or pseudocode notation';
export const subjectPseudocodeMissingStructure = 'Subject repair starter is prose rather than an actionable algorithm';
export const subjectWriteTaskNotAlgorithmic = 'Subject write-code task asks for prose instead of an algorithm or pseudocode';
export const subjectExerciseKindMismatch = 'Subject exercise prompt does not match its write-or-repair kind';
export const subjectRepairTargetMismatch = 'Subject repair starter does not contain the statement named in its prompt';
export const subjectRepairAlreadyCorrect = 'Subject repair starter is already correct for its prompt';
export const subjectChoiceContradictsTheory = 'Subject choice marks a fact stated in theory as incorrect';
export const subjectBooleanResultUnderspecified = 'Boolean result choice has no concrete input values';
export const subjectBooleanResultKeyMismatch = 'Boolean result choice has an incorrect answer key';
export const subjectNegationMarkedInvalid = 'Find-error marks a valid Boolean negation as a logical error';
export const subjectSingularChoiceHasMultipleKeys = 'A singular choice question has multiple correct answers';
export const subjectRecursiveMarkedSequential = 'A recursive algorithm is marked as sequential without branching or loops';
export const subjectFindErrorMultipleFalseOptions = 'Find-error has more than one option contradicted by the theory';
export const subjectBooleanPrecedenceMisclaimed = 'Find-error falsely labels a valid Boolean expression as invalid due to precedence';
export const subjectFindErrorMarksArithmeticOperation = 'Find-error labels a valid arithmetic operator as unused';

export function repairSubjectExerciseKindMismatch(activity, issue, locale='ru') {
  if(issue===subjectExerciseKindMismatch&&activity?.kind==='write-code'){
    const text=activity.title+'\n'+activity.prompt;
    if(!/(?:ч[её]тн\p{L}*|\beven\b|\bparity\b)/iu.test(text)||!/(?:числ\p{L}*|\bnumber\b)/iu.test(text)||!/(?:псевдокод|pseudocode)/iu.test(text))return null;
    return {...activity,title:locale==='ru'?'Проверь утверждение о чётности':'Check a claim about parity',
      prompt:locale==='ru'
        ?'Составь псевдокод, который по целому числу определяет, верно ли утверждение «число чётное». Укажи результат для обоих исходов проверки.'
        :'Write pseudocode that determines whether the claim “the number is even” is true for an integer. State the result for both outcomes.',
      explanation:locale==='ru'?'Проверь алгоритм на одном чётном и одном нечётном числе.':'Check the algorithm with one even and one odd number.',starter:null};
  }
  if(issue===subjectRepairTargetMismatch&&activity?.kind==='repair-code'){
    const instructions=activity.title+'\n'+activity.prompt;
    if(!/(?:исправ\p{L}*|поправ\p{L}*|fix\w*|correct\w*)\s+(?:это\s+|the\s+)?(?:утвержден\p{L}*|statement)/iu.test(instructions))return null;
    const quoted=/[«“"]([^»”"]{5,240})[»”"]/u.exec(activity.prompt)?.[1];
    if(!quoted)return null;
    return {...activity,starter:quoted};
  }
  return null;
}
export function makeSubjectIntervalRepairIncorrect(activity,locale='ru'){
  if(activity?.kind!=='repair-code')return null;
  const prompt=activity.title+'\n'+activity.prompt;
  const target=/(?:число\s+)?([a-z])\s+(?:больше|greater than|>)\s*(\d+)\s+(?:и|and)\s+(?:[a-z]\s*)?(?:меньше|less than|<)\s*(\d+)/iu.exec(prompt);
  const positive=/(?:число\s+)?([a-z])\s+положительн[а-яё]*[\s\S]{0,45}?меньше\s+(\d+)/iu.exec(prompt);
  const name=target?.[1]??positive?.[1],upper=target?.[3]??positive?.[2],lower=target?.[2]??'0';
  if(!name||!upper)return null;
  const variable=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const condition=new RegExp(`\\b${variable}\\s*>\\s*${lower}\\b[\\s\\S]{0,20}(?<!\\p{L})(?:and|и)(?!\\p{L})[\\s\\S]{0,20}\\b${variable}\\s*<\\s*${upper}\\b`,'iu');
  const source=activity.starter??'',match=condition.exec(source),connector=match&&/(?<!\p{L})(?:and|и)(?!\p{L})/iu.exec(match[0]);
  if(!match||!connector)return null;
  const broken=match[0].slice(0,connector.index)+(locale==='ru'?'или':'or')+match[0].slice(connector.index+connector[0].length);
  const starter=source.slice(0,match.index)+broken+source.slice(match.index+match[0].length);
  return {...activity,starter,explanation:locale==='ru'
    ? 'В стартере вместо «и» стоит «или»: достаточно выполнить только одну границу. Замени «или» на «и», чтобы число было больше нижней и меньше верхней границы одновременно.'
    : 'The starter uses “or” instead of “and”, so only one boundary needs to match. Replace “or” with “and” so the value is above the lower bound and below the upper bound.'};
}
export function makeSubjectParityRepairIncorrect(activity,locale='ru'){
  if(activity?.kind!=='repair-code'||!/(?:ч[её]тн|\beven\b)/iu.test(activity.title+'\n'+activity.prompt))return null;
  const starter=activity.starter??'';
  const match=/(?:если|if)\s*\(?\s*([\p{L}_][\p{L}\p{N}_]*)\s*(?:%|mod)\s*2\s*(==|=|!=|<>|≠)\s*0\s*\)?[\s\S]{0,140}?(?:вывести|output|print)\s*['"“]?\s*(?:ч[её]тн[\p{L}]*|even)(?!\p{L})[\s\S]{0,140}?(?:иначе|else)[\s\S]{0,80}?(?:вывести|output|print)\s*['"“]?\s*(?:неч[её]тн[\p{L}]*|odd)(?!\p{L})/iu.exec(starter);
  if(!match)return null;
  const comparison=match[2];
  const equality=['==','='].includes(comparison);
  const conditionCurrentlyCorrect=equality;
  const repairedStarter=conditionCurrentlyCorrect
    ?starter.slice(0,match.index)+match[0].replace(comparison,'!=')+starter.slice(match.index+match[0].length)
    :starter;
  return {...activity,starter:repairedStarter,explanation:locale==='ru'
    ? conditionCurrentlyCorrect
      ? 'В стартере условие намеренно перепутано: вместо «равно 0» стоит «не равно 0». Верни «равно 0», чтобы чётные и нечётные числа попадали в свои ветки.'
      : 'В стартовом алгоритме условие перепутано: остаток, не равный нулю, ведёт в ветку «Чётное». Замени «не равно 0» на «равно 0», чтобы чётные и нечётные числа распределялись верно.'
    : conditionCurrentlyCorrect
      ? 'The starter condition is intentionally reversed: it uses “does not equal 0” instead of “equals 0”. Restore “equals 0” so even and odd numbers go to the right branches.'
      : 'The starter reverses the condition: a nonzero remainder enters the Even branch. Change “does not equal 0” to “equals 0” so even and odd numbers go to the right branches.'};
}
export function makeSubjectUninitializedVariableRepairIncorrect(activity){
  if(activity?.kind!=='repair-code')return null;
  const explanation=activity.explanation??'';
  const named=/(?:переменн[\p{L}]*\s+)?([a-z])\s+не\s+инициализир[\p{L}]*|(?:variable\s+)?([a-z])\s+(?:is\s+)?(?:not initialized|uninitialized)/iu.exec(explanation);
  const variable=named?.[1]??named?.[2];
  if(!variable)return null;
  const lines=(activity.starter??'').split(/\r?\n/u),identifier=variable.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const assignment=new RegExp(`^\\s*${identifier}\\s*[:=]\\s*[^\\r\\n]+$`,'iu');
  const firstUse=lines.findIndex(line=>new RegExp(`(?:^|[^\\p{L}\\p{N}_])${identifier}(?=$|[^\\p{L}\\p{N}_])`,'iu').test(line)&&!assignment.test(line));
  if(firstUse<0)return null;
  const initializations=lines.map((line,index)=>assignment.test(line)&&index<firstUse?index:-1).filter(index=>index>=0);
  if(initializations.length!==1)return null;
  const initializationLine=lines[initializations[0]].trim();
  lines.splice(initializations[0],1);
  const promptLines=(activity.prompt??'').split(/\r?\n/u);
  const promptInitialization=promptLines.findIndex(line=>line.trim()===initializationLine);
  if(promptInitialization>=0)promptLines.splice(promptInitialization,1);
  return {...activity,starter:lines.join('\n'),...(promptInitialization>=0?{prompt:promptLines.join('\n')}:{})};
}
export const badBooleanKey = 'Find-error answer does not match the truth values of its Boolean equalities';
export const badBooleanSyntaxKey = 'Find-error labels a well-formed Boolean expression as incorrect without a stated requirement';
export const subjectRuntimeClaim = 'Subject lesson contains runtime verification for a model-assessed activity';
export const subjectProgramPrompt = 'Exercise asks for a program even though the learner requested subject notation without programming';

function actionablePseudocode(source){
  if(booleanClaim.test(String(source).trim()))return true;
  const lines=String(source).split(/\r?\n/u);
  const actions=lines.filter(line=>/^\s*(?:ввод|ввести|считать|прочитать|обработка|обработать|вывод|вывести|показать|input|read|process|output|print|begin|end)(?![\p{L}\p{N}_])(?:\s*\(|\s|$)/iu.test(line)).length;
  const conditional=/(?:^|[^\p{L}\p{N}_])(?:if|если)(?=$|[^\p{L}\p{N}_])[\s\S]{0,100}(?:<=|>=|==|!=|[=<>])/iu.test(source);
  const assignment=/^\s*[A-Za-z_$][\w$]*\s*(?:=|←)\s*\S/mu.test(source);
  return actions>=2||conditional||assignment;
}

function repairStarterMatch(activity){
  const prompt=activity.title+'\n'+activity.prompt,source=activity.starter??'';
  const requested=/(?:если|if|when)\s+(?:число\s+)?([a-z])\s*(?:is\s+)?(больше|меньше|greater than|less than|>=|<=|>|<)\s*([a-z]|\d+)/iu.exec(prompt);
  const actual=/(?:если|if)\s*\(?\s*([a-z])\s*(>=|<=|>|<|==|=|!=)\s*([a-z]|\d+)/iu.exec(source);
  const expectedOutput=/(?:выв\p{L}*|print|display)\s*['"“]([^'"”]+)['"”]/iu.exec(prompt)?.[1]?.trim();
  const actualOutput=/(?:вывести|output|print)\s*['"“]([^'"”]+)['"”]/iu.exec(source)?.[1]?.trim();
  if(!expectedOutput||!actualOutput||expectedOutput!==actualOutput)return null;
  const operator=value=>({больше:'>', 'greater than':'>', меньше:'<', 'less than':'<'}[value.toLowerCase()]??value);
  if(requested&&actual&&requested[1].toLowerCase()===actual[1].toLowerCase()&&operator(requested[2])===operator(actual[2])&&requested[3].toLowerCase()===actual[3].toLowerCase())return {source,condition:actual};

  // Subject pseudocode commonly names the value "число" rather than a
  // one-letter variable. Match only a single numeric comparison and require
  // the requested result to be the first (true-branch) output.
  const requestedNumber=/(?:число|number)\s+(больше|меньше|greater than|less than|>=|<=|>|<)\s*(\d+)/iu.exec(prompt);
  const actualNumber=/(?:если|if)\s+(?:число\s*)?(больше|меньше|greater than|less than|>=|<=|>|<)\s*(\d+)/iu.exec(source);
  if(!requestedNumber||!actualNumber||operator(requestedNumber[1])!==operator(actualNumber[1])||requestedNumber[2]!==actualNumber[2])return null;
  const condition=[actualNumber[0],null,operator(actualNumber[1]),actualNumber[2]];
  condition.rawOperator=actualNumber[1];
  condition.index=actualNumber.index;
  return {source,condition};
}

export function makeSubjectConditionRepairIncorrect(activity,locale='ru'){
  if(activity?.kind!=='repair-code')return null;
  const matched=repairStarterMatch(activity);
  if(!matched)return null;
  const inverse={'>':'<=','<':'>=','>=':'<','<=':'>','==':'!=','=':'!=','!=':'=='}[matched.condition[2]];
  if(!inverse)return null;
  const brokenCondition=matched.condition[0].replace(matched.condition.rawOperator??matched.condition[2],inverse);
  const starter=matched.source.slice(0,matched.condition.index)+brokenCondition+matched.source.slice(matched.condition.index+matched.condition[0].length);
  return {...activity,starter,explanation:locale==='ru'
    ? `В стартере намеренно изменено сравнение: вместо «${matched.condition[2]}» стоит «${inverse}». Верни «${matched.condition[2]}», чтобы условие соответствовало заданию.`
    : `The starter comparison was deliberately changed from “${matched.condition[2]}” to “${inverse}”. Restore “${matched.condition[2]}” so the condition matches the task.`};
}

export function makeSubjectSumRepairIncorrect(activity,locale='ru'){
  if(activity?.kind!=='repair-code')return null;
  const starter=String(activity.starter??'');
  const branches=starter.match(/(?:если|if)\s+[\s\S]*?(?:то|then)\s+(?:вывести|output|print)\s+([a-z])\s*\+\s*([a-z])\s*(?:;\s*)?(?:иначе|else)\s+(?:вывести|output|print)\s+([a-z])\s*\+\s*([a-z])/iu);
  if(branches && [branches[1].toLowerCase(),branches[2].toLowerCase()].sort().join(',')===[branches[3].toLowerCase(),branches[4].toLowerCase()].sort().join(',') && /(?:сумм|сложен|\badd|\+)/iu.test(activity.title+'\n'+activity.prompt)){
    const [,a,b]=branches;
    return {...activity,prompt:locale==='ru'?'Исправь псевдокод, чтобы он выводил сумму двух введённых чисел.':'Fix the pseudocode so it outputs the sum of the two inputs.',starter:locale==='ru'?`НАЧАЛО\nВВЕСТИ ${a}\nВВЕСТИ ${b}\nВЫВЕСТИ ${a} - ${b}\nКОНЕЦ`:`START\nINPUT ${a}\nINPUT ${b}\nOUTPUT ${a} - ${b}\nEND`,explanation:locale==='ru'?`Замени минус на плюс: нужно вывести ${a} + ${b}.`:`Replace minus with plus to output ${a} + ${b}.`};
  }
  if(!/(?:сумм\w*|\badd\w*\b)/iu.test(activity.title+'\n'+activity.prompt))return null;
  const expression=/(?:вывести|output)\s+([A-Z])\s*\+\s*([A-Z])|\b(?:result|результат)\s*=\s*([a-z])\s*\+\s*([a-z])/iu.exec(starter);
  if(!expression)return null;
  const start=expression.index,end=start+expression[0].length;
  return {...activity,starter:starter.slice(0,start)+expression[0].replace('+','-')+starter.slice(end),
    explanation:locale==='ru'
      ? 'В стартере перепутан знак сложения: вместо A + B записано A - B. Замени минус на плюс, чтобы вывести сумму двух введённых чисел.'
      : 'The starter uses subtraction instead of addition: it says A - B rather than A + B. Replace the minus sign with plus to output the sum of the two inputs.'};
}

function valueOfAtom(atomText) {
  const words = atomText.toLowerCase().split(/\s+/u);
  const literal = words.pop();
  return (literal === 'true' || literal === 'истина') !== (words.length % 2 === 1);
}

function equalitiesWithWrongValue(options) {
  const matches = options.map(option=>booleanClaim.exec(option.trim()));
  if (matches.some(match=>!match)) return null;
  return matches.flatMap(([,left,operator,right,expected],index)=>{
    const value = !operator ? valueOfAtom(left) : ['and','и'].includes(operator.toLowerCase())
      ? valueOfAtom(left) && valueOfAtom(right) : valueOfAtom(left) || valueOfAtom(right);
    return value === valueOfAtom(expected) ? [] : [{index,value}];
  });
}

export function repairBooleanFindError(activity, issue, locale) {
  if (activity.kind !== 'find-error') return null;
  const ru = locale === 'ru';
  if (issue === badBooleanKey) {
    const wrong = equalitiesWithWrongValue(activity.options);
    if (wrong?.length !== 1) return null;
    const {index,value} = wrong[0];
    const label = ru ? (value ? 'ИСТИНА' : 'ЛОЖЬ') : (value ? 'TRUE' : 'FALSE');
    return {...activity, answers:[index], explanation:ru
      ? 'Левая часть неверного равенства даёт '+label+'. Справа указано противоположное значение.'
      : 'The left side of the incorrect equality evaluates to '+label+'. The right side states the opposite value.'};
  }
  if (issue !== badBooleanSyntaxKey) return null;
  const expression = standaloneBooleanQuestion.exec(activity.prompt.trim())?.[1];
  if (!expression || expression.length > 270) return null;
  const missingOperator = expression.replace(new RegExp(booleanConnective, 'iu'), ' ');
  const negated = (ru ? 'НЕ' : 'NOT')+' ('+expression+')';
  return {...activity,
    title:ru ? 'Найди синтаксическую ошибку' : 'Find the syntax error',
    prompt:ru ? 'В каком выражении пропущена логическая операция?' : 'Which expression is missing a logical operator?',
    explanation:ru ? 'В первой паре переменных ошибочного выражения между ними нет операции. И и ИЛИ связывают две части, а НЕ применяется к одной.'
      : 'The incorrect expression has no operator between the first pair of variables. AND and OR join two expressions, while NOT applies to one.',
    ...shuffleChoices([expression,negated,missingOperator],[2]),
  };
}

export function repairRepeatedBooleanPractice(items, sections, request) {
  const goal = request.goal.replace(noProgramming,'');
  if (request.subject.kind === 'language' || /программир|написать (?:код|программу)|\b(?:coding|programming|write code)\b/iu.test(goal)) return null;
  const conjunction = /(?:оба условия|оба входа) истинны|\bboth (?:conditions|inputs) are true\b/iu;
  const repair = items.find(item=>item.kind==='repair-code'&&conjunction.test(item.prompt));
  const write = items.find(item=>item.kind==='write-code'&&conjunction.test(item.prompt));
  if (!write || typeof repair?.starter !== 'string') return null;
  const names = /^if\s*\(\s*([a-z][0-9]*)\s+and\s+([a-z][0-9]*)\s*\)\s+then\s+return\s+true\s+else\s+return\s+false[.;]?$/iu.exec(repair.starter.trim());
  if (!names || names[1].toLowerCase()===names[2].toLowerCase() || !Array.isArray(sections) ||
      !sections.some(section=>/логическ[\p{L}\s,]+(?:^|[^\p{L}])ИЛИ(?!\p{L})|\blogical (?:operations|operators)\b[^.]*\bOR\b/iu.test(section?.body??''))) return null;
  const tr = (ru,en)=>request.locale==='ru'?ru:en;
  return new Map([
    [repair, {...repair, title:tr('Исправь логическое равенство','Fix the Boolean equality'),
      prompt:booleanEqualityTask(request.locale),
      starter:tr('ИСТИНА ИЛИ ЛОЖЬ = ЛОЖЬ','TRUE OR FALSE = FALSE'),
      explanation:tr('Для ИЛИ достаточно, чтобы хотя бы одна часть была истинной.','OR is true when at least one operand is true.')}],
    [write, {...write, title:tr('Запиши условие','Write a condition'),
      prompt:tr('Запиши логическое выражение с переменными '+names[1]+' и '+names[2]+'. Оно должно быть истинным только когда обе переменные истинны.',
        'Write a Boolean expression with variables '+names[1]+' and '+names[2]+'. It should be true exactly when both variables are true.'),
      explanation:tr('Выбери операцию, которая требует истинности сразу обеих частей.','Choose the operation that requires both operands to be true.')}],
  ]);
}

export function subjectQuality(request, sections = []) {
  if (request.subject.kind === 'language') return null;
  const goal = request.goal ?? '';
  const explicitlyPython = pythonName.test(request.subject.title) ||
    (pythonName.test(goal) && !/(?:без|не используй|without|avoid)\s+(?:\bpython\b|пайтона?)/iu.test(goal));
  const explicitlyJavaScript=javascriptName.test(request.subject.title+' '+goal);
  return {restrictPython:!explicitlyPython,restrictJavaScript:!explicitlyJavaScript,restrictProgramming:noProgramming.test(goal)};
}

export function assertSubjectTheory(content, quality) {
  if (!quality) return;
  if (content.practice?.verification) throw new Error(subjectRuntimeClaim);
  if (quality.restrictPython && Array.isArray(content.sections) && content.sections.some(section=>pythonSource.test(section?.example ?? ''))) throw new Error(unexpectedPython);
  if (quality.restrictJavaScript && Array.isArray(content.sections) && content.sections.some(section=>javascriptSource.test(section?.example ?? ''))) throw new Error(unexpectedJavaScript);
}

function statedAsFact(option, sections) {
  const phrase=String(option??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ').trim();
  if(phrase.length<3||!Array.isArray(sections))return false;
  const words=phrase.match(/[\p{L}\p{N}]+/gu)??[];
  const stem=word=>word.toLocaleLowerCase().replace(/(?:иями|ями|ами|ого|его|ому|ему|ыми|ими|ую|юю|ая|яя|ое|ее|ые|ие|ой|ей|ом|ем|ам|ям|ах|ях|ов|ев|ы|и|а|я|у|ю|е|о)$/u,'');
  for(const section of sections){
    const body=String(section?.body??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,' ');
    const spans=[];
    let exact=body.indexOf(phrase);while(exact>=0){spans.push([exact,exact+phrase.length]);exact=body.indexOf(phrase,exact+phrase.length);}
    if(words.length>1){
      const bodyWords=[...body.matchAll(/[\p{L}\p{N}]+/gu)];
      for(let index=0;index<=bodyWords.length-words.length;index++){
        const matches=words.every((word,offset)=>{
          const candidate=bodyWords[index+offset][0];
          if(word===candidate)return true;
          if(!/^[а-яё]+$/iu.test(word)||!/^[а-яё]+$/iu.test(candidate))return false;
          const left=stem(word),right=stem(candidate);
          return left.length>=4&&left===right;
        });
        if(matches)spans.push([bodyWords[index].index,bodyWords[index+words.length-1].index+bodyWords[index+words.length-1][0].length]);
      }
    }
    for(const [at] of spans){
      const before=body.slice(0,at),sentenceStart=Math.max(before.lastIndexOf('.'),before.lastIndexOf('!'),before.lastIndexOf('?'),before.lastIndexOf('\n'));
      const clause=before.slice(sentenceStart+1);
      if(!/(?:^|[^\p{L}])(?:не|нет|not|no|without|except|кроме|исключа)[^\p{L}]*(?:\p{L}+\s*){0,4}$/iu.test(clause))return true;
    }
  }
  return false;
}

function booleanResultFor(activity){
  if(!['single-choice','multiple-choice'].includes(activity.kind)||!Array.isArray(activity.options))return null;
  const prompt=activity.title+'\n'+activity.prompt;
  const values=new Map(),valueOf=text=>/^(?:true|истина)$/iu.test(text)?true:/^(?:false|ложь)$/iu.test(text)?false:null;
  const wordStart='(?<![\\p{L}\\p{N}_])',wordEnd='(?![\\p{L}\\p{N}_])';
  const numericValues=new Map();
  for(const match of prompt.matchAll(new RegExp(`${wordStart}([A-Z])\\s*=\\s*(-?\\d+(?:\\.\\d+)?)${wordEnd}`,'giu')))numericValues.set(match[1].toLocaleLowerCase(),Number(match[2]));
  const comparisons=[...prompt.matchAll(new RegExp(`${wordStart}\\(?\\s*([A-Z])\\s*(===|==|!=|<>|<=|>=|<|>)\\s*(-?\\d+(?:\\.\\d+)?)\\s*\\)?`,'giu'))];
  const compare=(left,operator,right)=>({'===':left===right,'==':left===right,'!=':left!==right,'<>':left!==right,'<':left<right,'>':left>right,'<=':left<=right,'>=':left>=right}[operator]);
  for(let index=0;index<comparisons.length-1;index++){
    const first=comparisons[index],second=comparisons[index+1],between=prompt.slice(first.index+first[0].length,second.index);
    const connective=/(?:&&|\|\||\bAND\b|\bOR\b|(?:^|[^\p{L}])(?:И|ИЛИ)(?!\p{L}))/iu.exec(between);
    if(!connective)continue;
    const left=numericValues.get(first[1].toLocaleLowerCase()),right=numericValues.get(second[1].toLocaleLowerCase());
    if(left===undefined||right===undefined)continue;
    const firstResult=compare(left,first[2],Number(first[3])),secondResult=compare(right,second[2],Number(second[3]));
    return /(?:AND|И|&&)/iu.test(connective[0])?firstResult&&secondResult:firstResult||secondResult;
  }
  if(comparisons.length===1){
    const match=comparisons[0],value=numericValues.get(match[1].toLocaleLowerCase());
    if(value!==undefined)return compare(value,match[2],Number(match[3]));
  }
  const comparison=new RegExp(`${wordStart}(-?\\d+(?:\\.\\d+)?)\\s*(===|==|!=|<>|<=|>=|=|<|>)\\s*(-?\\d+(?:\\.\\d+)?)${wordEnd}`,'u').exec(prompt);
  if(comparison){const left=Number(comparison[1]),right=Number(comparison[3]);return {'===':left===right,'==':left===right,'=':left===right,'!=':left!==right,'<>':left!==right,'<':left<right,'>':left>right,'<=':left<=right,'>=':left>=right}[comparison[2]];}
  for(const match of prompt.matchAll(new RegExp(`${wordStart}([A-Z])\\s*=\\s*(true|false|истина|ложь)${wordEnd}`,'giu')))values.set(match[1].toLocaleLowerCase(),valueOf(match[2]));
  const expressionText=new RegExp(`(?:${wordStart}(?:выражени\\p{L}*|expression)\\s*:?\\s*)([^\\r\\n?!.]{1,180})`,'iu').exec(prompt)?.[1];
  if(expressionText){
    const tokens=[...expressionText.matchAll(new RegExp(`${wordStart}(true|false|истина|ложь|AND|OR|NOT|И|ИЛИ|НЕ|[A-Z])${wordEnd}|(&&|\\|\\||!(?!=))|([()])`,'giu'))];
    const contiguous=tokens.length>0&&tokens.every((token,index)=>{
      const previous=index?tokens[index-1]:null,between=expressionText.slice(previous?previous.index+previous[0].length:0,token.index);
      return !/[^\s]/u.test(between);
    })&&!/[^\s()]/u.test(expressionText.slice(tokens.at(-1).index+tokens.at(-1)[0].length));
    if(contiguous){
      const parts=tokens.map(token=>token[3]??token[2]??token[1].toLocaleUpperCase());let cursor=0,valid=true;
      const parsePrimary=()=>{
        if(parts[cursor]==='NOT'||parts[cursor]==='НЕ'||parts[cursor]==='!'){cursor++;const value=parsePrimary();return value===null?null:!value;}
        if(parts[cursor]==='('){cursor++;const result=parseOr();if(parts[cursor]!==')')throw new Error('unbalanced');cursor++;return result;}
        const token=parts[cursor++];if(token==='TRUE'||token==='ИСТИНА')return true;if(token==='FALSE'||token==='ЛОЖЬ')return false;
        if(/^[A-Z]$/u.test(token)){const value=values.get(token.toLocaleLowerCase());return typeof value==='boolean'?value:null;}
        throw new Error('operand');
      };
      const parseAnd=()=>{let result=parsePrimary();while(parts[cursor]==='AND'||parts[cursor]==='И'||parts[cursor]==='&&'){cursor++;const right=parsePrimary();if(result===null||right===null)result=null;else result=result&&right;}return result;};
      const parseOr=()=>{let result=parseAnd();while(parts[cursor]==='OR'||parts[cursor]==='ИЛИ'||parts[cursor]==='||'){cursor++;const right=parseAnd();if(result===null||right===null)result=null;else result=result||right;}return result;};
      try{const result=parseOr();if(cursor===parts.length)return result;}catch{valid=false;}
      if(!valid)return null;
    }
  }
  const literalExpression=new RegExp(`${wordStart}(true|false|истина|ложь)\\s*(AND|OR|И|ИЛИ)\\s*(true|false|истина|ложь)${wordEnd}`,'iu').exec(prompt);
  const expression=literalExpression??new RegExp(`${wordStart}([A-Z])\\s*(AND|OR|И|ИЛИ)\\s*([A-Z])${wordEnd}`,'iu').exec(prompt);
  if(!expression)return null;
  const left=valueOf(literalExpression?expression[1]:String(values.get(expression[1].toLocaleLowerCase())));
  const right=valueOf(literalExpression?expression[3]:String(values.get(expression[3].toLocaleLowerCase())));
  if(left===null||right===null)return null;
  const result=['AND','И'].includes(expression[2].toLocaleUpperCase())?left&&right:left||right;
  return result;
}

function literalBooleanExpressionResult(expression){
  const source=String(expression??'').replace(/^\s*(?:[A-Za-z_$][\w$]*\s*=)\s*/u,'').trim();
  if(!source||/[A-Za-z_$]/u.test(source.replace(/\b(?:true|false|and|or|not)\b/giu,'')))return null;
  return booleanResultFor({kind:'single-choice',title:'',prompt:'Expression: '+source,options:[]});
}

function correctedBooleanExpression(activity){
  const expression=/(?:исправлен\p{L}*\s+выражени\p{L}*|corrected expression)\s*:\s*([^\n.!?]+)/iu.exec(activity.explanation??'')?.[1];
  if(!expression)return null;
  const assignment=/^[\s\S]*?\b(?:result|результат)\s*=\s*/iu.exec(expression);
  return assignment?expression.slice(assignment[0].length).trim():expression.trim();
}

function hasVerifiedBooleanResultKey(activity){
  const result=booleanResultFor(activity);
  if(result===null||activity.answers?.length!==1)return false;
  const valueOf=text=>/^(?:true|истина)$/iu.test(text)?true:/^(?:false|ложь)$/iu.test(text)?false:null;
  const matching=activity.options.flatMap((option,index)=>valueOf(String(option).trim())===result?[index]:[]);
  return matching.length===1&&activity.answers[0]===matching[0];
}

export function assertSubjectActivity(activity, quality, sections = []) {
  if (!quality) return;
  if(['single-choice','multiple-choice'].includes(activity.kind)&&Array.isArray(activity.options)){
    const prompt=activity.title+'\n'+activity.prompt;
    const booleanOptions=activity.options.every(option=>/^(?:true|false|истина|ложь|null|undefined|не определено)$/iu.test(String(option).trim()));
    const asksOneResult=/(?:какое|какой)\s+(?:значение|результат)|\b(?:what|which)\s+(?:value|result)\b|(?:определ\p{L}*|вычисл\p{L}*|find)\s+(?:значение|результат|value|result)|выбер\p{L}*\s+(?:правильн\p{L}*\s+)?значение/iu.test(prompt);
    const namesOperation=/\b(?:AND|OR|NOT)\b|(?:^|[^\p{L}])(?:И|ИЛИ|НЕ)(?!\p{L})|&&|\|\||!|(?:===|==|!=|<>|<=|>=|=|<|>)/iu.test(prompt);
    if(booleanOptions&&asksOneResult&&namesOperation){
      if(booleanResultFor(activity)===null)throw new Error(subjectBooleanResultUnderspecified);
      if(!hasVerifiedBooleanResultKey(activity))throw new Error(subjectBooleanResultKeyMismatch);
    }
  }
  if(activity.kind==='multiple-choice'&&Array.isArray(activity.options)&&Array.isArray(activity.answers)){
    const prompt=activity.title+'\n'+activity.prompt,explanation=activity.explanation??'';
    if(activity.answers.length>1&&/(?:какой|какая|какое)\s+(?:из\s+)?(?:следующ[а-яё]*\s+)?(?:алгоритм|вариант|утвержден|способ|значени\p{L}*|оператор|результат|число)|\bwhich\s+(?:one\s+of\s+)?(?:the\s+)?(?:algorithm|statement|option|method|value|operator|result|number)\b/iu.test(prompt))throw new Error(subjectSingularChoiceHasMultipleKeys);
    if(/(?:последовательн[а-яё]*|sequential)/iu.test(prompt+' '+explanation)&&/(?:без\s+(?:ветвлен[а-яё]*|циклов)|without\s+(?:branch(?:ing)?|loops?))/iu.test(explanation)&&
      activity.answers.some(index=>/(?:рекурс|recurs)/iu.test(activity.options[index]??'')))throw new Error(subjectRecursiveMarkedSequential);
  }
  if(['single-choice','multiple-choice'].includes(activity.kind)&&Array.isArray(activity.options)&&Array.isArray(activity.answers)){
    const prompt=activity.title+'\n'+activity.prompt;
    const asksForFalse=/(?:какой|какая|какое|что)[^?\n]{0,100}(?:не\s+(?:относ|включ|явля|принадлеж|соответств)|неверн|ложн)|\b(?:which|what)[^?\n]{0,100}\b(?:not|incorrect|false|doesn't|isn't)\b/iu.test(prompt);
    if(!asksForFalse&&!hasVerifiedBooleanResultKey(activity)&&activity.options.some((option,index)=>!activity.answers.includes(index)&&statedAsFact(option,sections)))throw new Error(subjectChoiceContradictsTheory);
  }
  const instructions = activity.title+'\n'+activity.prompt;
  const correctionIntent=/(?:исправ\p{L}*|поправ\p{L}*|почин\p{L}*|fix(?:es|ed|ing)?|repair(?:s|ed|ing)?|correct(?:s|ed|ing)?)\s+(?:ошибк\p{L}*\s+(?:в\s+)?|(?:the\s+)?)(?:код\p{L}*|псевдокод\p{L}*|алгоритм\p{L}*|утвержден\p{L}*|равенств\p{L}*|code|pseudocode|algorithm|statement|equality)/iu.test(instructions);
  if(activity.kind==='write-code'&&correctionIntent)throw new Error(subjectExerciseKindMismatch);
  const statementRepair=activity.kind==='repair-code'&&/(?:исправ\p{L}*|поправ\p{L}*|correct\w*|fix\w*)\s+(?:это\s+|the\s+)?(?:утвержден\p{L}*|statement)/iu.test(instructions);
  const quotedStatement=statementRepair?/[«“"]([^»”"]{5,240})[»”"]/u.exec(activity.prompt)?.[1]:null;
  const normalizeStatement=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}]+/gu,' ').trim();
  const statementIsStarter=!!quotedStatement&&normalizeStatement(activity.starter).includes(normalizeStatement(quotedStatement));
  if(statementRepair&&quotedStatement&&!statementIsStarter)throw new Error(subjectRepairTargetMismatch);
  if(activity.kind==='find-error'&&/(?:логическ[а-яё\s]*ошибк|ошибк[а-яё\s]*логик|logical error|error in logic)/iu.test(instructions)&&Array.isArray(activity.options)&&Array.isArray(activity.answers)&&
    activity.answers.some(index=>/^\s*(?:если|if)\s+(?:не|not)\s+[a-z]\s*,?\s*(?:то|then)\s+[a-z]\s*[.!]?\s*$/iu.test(activity.options[index]??'')))throw new Error(subjectNegationMarkedInvalid);
  if(activity.kind==='find-error'&&Array.isArray(activity.options)&&Array.isArray(sections)){
    const theory=sections.map(section=>section.body??'').join(' ').normalize('NFKC').toLocaleLowerCase();
    const contradicted=activity.options.filter(option=>{
      const match=/^\s*.+?\s+не\s+(?:включает(?:ся)?(?:\s+в\s+себя)?|изучает)\s+(?:изучение\s+)?(.+?)[.!?]?\s*$/iu.exec(option??'');
      return match&&theory.includes(match[1].trim().toLocaleLowerCase());
    });
    if(contradicted.length>1)throw new Error(subjectFindErrorMultipleFalseOptions);
  }
  if(activity.kind==='find-error'&&/(?:какой|какая|какое)\s+оператор[^?\n]{0,90}(?:не\s+использ|не\s+явля|not\s+used)[^?\n]{0,60}(?:арифмет|arithmetic)/iu.test(instructions)&&
    Array.isArray(activity.options)&&activity.options.length>1&&activity.options.every(option=>/^[+\-*/%]$/u.test(String(option).trim())))throw new Error(subjectFindErrorMarksArithmeticOperation);
  if(activity.kind==='find-error'&&Array.isArray(activity.options)&&
    /(?:ошибк|error|invalid|корректн|valid)/iu.test(instructions)&&
    /(?:не\s+(?:является|считается)\s+(?:корректн|правильн)|not\s+(?:a\s+)?valid|does not account for)\p{L}*.{0,100}(?:приоритет|precedence)/iu.test(activity.explanation??'')&&
    activity.options.length>1&&activity.options.every(option=>literalBooleanExpressionResult(option)!==null)){
    throw new Error(subjectBooleanPrecedenceMisclaimed);
  }
  const labelledPseudocode = pseudocodeLabel.test(instructions);
  if (quality.restrictProgramming && ['write-code','repair-code'].includes(activity.kind) &&
      !labelledPseudocode && programWording.test(instructions)) throw new Error(subjectProgramPrompt);
  if (quality.restrictPython &&
      [activity.starter,...(activity.kind==='find-error'?activity.options:[])].some(source=>pythonSource.test(source??''))) {
    throw new Error(unexpectedPython);
  }
  if(quality.restrictJavaScript&&
      [activity.starter,...(activity.kind==='find-error'?activity.options:[])].some(source=>javascriptSource.test(source??'')))throw new Error(unexpectedJavaScript);
  if(quality.restrictPython&&activity.kind==='repair-code'&&!statementIsStarter&&!actionablePseudocode(activity.starter??'')) {
    throw new Error(subjectPseudocodeMissingStructure);
  }
  if(quality.restrictPython&&activity.kind==='write-code'&&
      !/(?:\b(?:code|program|algorithm|pseudocode|expression|equation)\b|код|программ[ауые]|алгоритм|псевдокод|выражени[ея]|равенств[оа])/iu.test(instructions)) {
    throw new Error(subjectWriteTaskNotAlgorithmic);
  }
  if(quality.restrictPython&&activity.kind==='repair-code'){
    if(/(?:(?:алгоритм|стартер|код|пример|выражени\p{L}*|услови\p{L}*)\s+(?:уже\s+)?(?:корректен|правильн\p{L}*|верн\p{L}*|работает\s+(?:правильно|корректно))|ничего\s+не\s+(?:нужно\s+)?(?:менять|исправлять)|(?:менять|исправлять)\s+ничего\s+не\s+нужно|already correct|nothing to (?:fix|repair)|(?:the\s+)?(?:code|starter|algorithm)\s+(?:already\s+)?works\s+correctly)/iu.test(activity.explanation??''))
      throw new Error(subjectRepairAlreadyCorrect);
    const target=(activity.title+'\n'+activity.prompt).match(/(?:число\s+)?([a-z])\s+положительн[а-яё]*[\s\S]{0,45}?меньше\s+(\d+)/iu);
    const source=activity.starter??'';
    // An unnecessary conditional is not a behavioral error when both branches
    // print the same sum, including the reversed operand order.
    const branches=source.match(/(?:если|if)\s+[\s\S]*?(?:то|then)\s+(?:вывести|output|print)\s+([a-z])\s*\+\s*([a-z])\s*(?:;\s*)?(?:иначе|else)\s+(?:вывести|output|print)\s+([a-z])\s*\+\s*([a-z])/iu);
    if(branches && [branches[1].toLowerCase(),branches[2].toLowerCase()].sort().join(',')===[branches[3].toLowerCase(),branches[4].toLowerCase()].sort().join(',') && /(?:сумм|сложен|\badd|\+).*/iu.test(instructions))throw new Error(subjectRepairAlreadyCorrect);
    if(/(?:сумм\w*|\badd\w*\b)/iu.test(activity.title+'\n'+activity.prompt)&&
      /\b(?:result|результат)\s*=\s*([a-z])\s*\+\s*([a-z])/iu.test(source))throw new Error(subjectRepairAlreadyCorrect);
    if(target){
      const variable=target[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),bound=target[2];
      const word='(?:^|[^\\p{L}\\p{N}_])',end='(?=$|[^\\p{L}\\p{N}_])';
      const condition=new RegExp(`\\b${variable}\\s*>\\s*0\\b[\\s\\S]{0,60}${word}(?:and|и)${end}[\\s\\S]{0,40}\\b${variable}\\s*<\\s*${bound}\\b`,'iu');
      const correctBranches=new RegExp(`${word}(?:if|если)${end}[\\s\\S]*?${word}(?:then|то)${end}[\\s\\S]*?${word}(?:true|истинно)${end}[\\s\\S]*?${word}(?:else|иначе)${end}[\\s\\S]*?${word}(?:false|ложно)${end}`,'iu');
      if(condition.test(source)&&correctBranches.test(source))throw new Error(subjectRepairAlreadyCorrect);
    }
    if(repairStarterMatch(activity)||makeSubjectIntervalRepairIncorrect(activity))throw new Error(subjectRepairAlreadyCorrect);
    const starterResult=literalBooleanExpressionResult(activity.starter??'');
    const corrected=correctedBooleanExpression(activity);
    if(starterResult!==null&&corrected!==null&&starterResult===literalBooleanExpressionResult(corrected))throw new Error(subjectRepairAlreadyCorrect);
  }
  if (activity.kind !== 'find-error') return;
  const wrong = equalitiesWithWrongValue(activity.options);
  if (wrong && (wrong.length!==1 || wrong[0].index!==activity.answers[0])) throw new Error(badBooleanKey);
  const noError = activity.options.findIndex(option=>noExpressionError.test(option.trim()));
  if(standaloneBooleanQuestion.test(activity.prompt.trim())&&activity.answers[0]!==noError)throw new Error(badBooleanSyntaxKey);
}

