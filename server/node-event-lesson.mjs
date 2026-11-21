import {randomInt} from 'node:crypto';
import {shuffleChoices} from './compact-lesson.mjs';
import {checkedMaterial} from './generated-material.mjs';
import {hasWriteSolution} from './generation-privacy.mjs';
import {inspectMaterialExecution} from './material-execution.mjs';
import {negativeProbe} from './negative-probe.mjs';
import {nodeEventHandler} from '../src/content/runtime-practice.mjs';
import {renderNodeEventCondition,renderNodeEventDispatch,renderNodeEventSource} from './node-event-source.mjs';

export function nodeEventLessonField(context){
 const goal=context.learningRequest?.goal??'';
 const topic=[context.node?.title,context.node?.outcome].join(' ');
 const wantsDom=/(?:\bdom\b|document object model|объектн[а-яё]*\s+модел[а-яё]*\s+документ)/iu.test(goal);
 const domTopic=/(?:\bdom\b|document object model|\bdom[- ]node\b|узел[а-яё]*\s+dom)/iu.test(topic);
 if(context.intent!=='curriculum-material'||context.lessonFormat!=='activities-v2'||context.runtimeLanguage!=='javascript'||
  context.learningRequest?.level!=='beginner'||(!wantsDom&&!/(?:объект[а-яё]*\s+событи|\bevent object\b|событи|\bevents?\b)/iu.test(goal))||
  (!domTopic&&!/событи|\bevents?\b/iu.test(topic))||
  /фильтр|цикл|коллекц|массив|асинхрон|EventEmitter|EventTarget|\b(?:filter|array|loop|async|timer|stdin)\b/iu.test(topic))return null;
 if(wantsDom&&domTopic)return 'target-id';
 if(/\btarget\b/iu.test(context.node.outcome)&&/разбор|данны|читат|чтение|извлеч|выдел|\b(?:read|extract|data)\b/iu.test(topic))return 'target-id';
 if(/проверк[а-яё]*\s+тип[а-яё]*\s+событи|\bcheck(?:ing)?\s+(?:the\s+)?event type\b/iu.test(topic)&&
  /сообщени|\bmessage\b/iu.test(context.node.outcome))return 'type-check';
 if(/выбор\s+(?:подходящей\s+)?функции|\b(?:choose|select|look up)\s+(?:the\s+|a\s+)?(?:handler|handling function)\b/iu.test(topic)&&
  /тип[а-яё]*\s+событи|\bevent type\b/iu.test(context.node.outcome))return 'handler-selection';
 if(context.node.prerequisites?.length===0&&/\btype\b/iu.test(goal))return 'type';
 return 'type';
}

export async function generateNodeEventLesson(context,provider,execute,signal,field){
 const target=field==='target-id',condition=field==='type-check',dispatch=field==='handler-selection';
 const branching=condition||dispatch;
 const fieldPath=target?'target.id':'type';
 const answer=await provider.respond({...context,lessonTransport:'runtime-cases-v1',runtimeLesson:{phase:'node-event-source',facts:{repair:!dispatch,lesson:true,...(field==='type'?{}:{field})}}},signal);
 signal.throwIfAborted();
 const {title,objectNote,...draft}=answer??{};
 if([[title,100],[objectNote,320]].some(([value,max])=>typeof value!=='string'||!value.trim()||value.length>max))throw new Error('Invalid event lesson explanation');

 const ru=context.learningRequest.locale==='ru', tr=(russian,english)=>ru?russian:english;
 const values=target?['menu','search','save','help','close','profile']:['click','keydown','submit','focus','blur','input'];
 const offset=randomInt(values.length);
 const [aValue,bValue,cValue,dValue]=values.slice(offset).concat(values.slice(0,offset));
 const handlerCases=(handlers,types=Object.keys(handlers))=>types.map(type=>({type,handlers}));
 const theoryCases=dispatch?handlerCases({click:tr('Открыто меню','Menu opened'),focus:tr('Поле готово','Field ready')}):[
  {type:'click',expected:'click',match:tr('Кнопка нажата','Button clicked'),other:tr('Ожидаем клик','Waiting for click')},
  {type:'focus',expected:'click',match:tr('Кнопка нажата','Button clicked'),other:tr('Ожидаем клик','Waiting for click')},
 ];
 const repairCases=dispatch?[...handlerCases({blur:tr('Поле закрыто','Field closed'),submit:tr('Данные сохранены','Data saved')},['submit','blur']),
  ...handlerCases({input:tr('Текст изменён','Text changed'),click:tr('Выбран пункт','Item selected')},['input'])]:[
  {type:'blur',expected:'submit',match:tr('Форма отправлена','Form submitted'),other:tr('Отправки пока нет','Waiting for submit')},
  {type:'submit',expected:'submit',match:tr('Форма отправлена','Form submitted'),other:tr('Отправки пока нет','Waiting for submit')},
 ];
 const writeCases=dispatch?[...handlerCases({keydown:tr('Ввод начат','Input started'),keyup:tr('Ввод завершён','Input ended')}),
  ...handlerCases({focus:tr('Поле выбрано','Field selected'),submit:tr('Форма готова','Form ready')},['focus'])]:[
  {type:'keydown',expected:'keydown',match:tr('Клавиша нажата','Key pressed'),other:tr('Нажатия пока нет','Waiting for key press')},
  {type:'keyup',expected:'keydown',match:tr('Клавиша нажата','Key pressed'),other:tr('Нажатия пока нет','Waiting for key press')},
 ];
 const outputFor=cases=>cases.map(({type,expected,match,other,handlers})=>handlers?handlers[type]:type===expected?match:other).join('\n');
 const renderBranch=dispatch?renderNodeEventDispatch:renderNodeEventCondition;
 const [first,second,repairValue,writeValue]=branching
  ? [outputFor(theoryCases.slice(0,1)),outputFor(theoryCases.slice(1)),outputFor(repairCases),outputFor(writeCases)]
  : [aValue,bValue,cValue,dValue];
 const firstCase=branching?renderBranch(draft,theoryCases.slice(0,1)):null;
 const reading=branching?{...firstCase,probe:{code:renderBranch(draft,theoryCases.slice(1)).reference}}:
  renderNodeEventSource(draft,first,true,second,false,field);
 const repair=dispatch?{reference:reading.practice.select,starter:reading.practice.starter}
  :condition?renderBranch(draft,repairCases):renderNodeEventSource(draft,repairValue,true,undefined,false,field);
 const write=dispatch?{reference:reading.practice.call}
  :condition?renderBranch(draft,writeCases):renderNodeEventSource(draft,writeValue,true,undefined,false,field);
 const run=source=>execute({language:'javascript',entry:'main.js',files:{'main.js':source},stdin:''},signal);
 const [firstResult,secondResult]=await Promise.all([run(reading.reference),run(reading.probe.code)]);
 const invalidResult=await run(reading.errorCase);
 if([firstResult,secondResult,invalidResult].some(result=>result.status==='unavailable'))throw Object.assign(new Error('Generated material execution unavailable'),{code:'EXECUTION_UNAVAILABLE'});
 if(firstResult.status!=='success'||firstResult.stdout!==first+'\n'||secondResult.status!=='success'||secondResult.stdout!==second+'\n')throw new Error('Node.js event function does not use the supplied event type');
 if(invalidResult.status!=='error'||!invalidResult.stderr.includes('TypeError')||(target&&!invalidResult.stderr.includes("reading 'id'"))||(dispatch&&!invalidResult.stderr.includes('is not a function')))throw new Error('Missing actual interpreter/compiler error');

 const item=(kind,title,prompt,explanation,options=[],answers=[],starter=null)=>({id:kind,kind,title,prompt,explanation,options,answers,starter});
 const choice=(kind,title,prompt,explanation,options,answers)=>({...item(kind,title,prompt,explanation),...shuffleChoices(options,answers)});
 const outputLabel=tr('Ожидаемый вывод','Expected output');
 const fieldRead=dispatch?tr('Тип события служит ключом в объекте обработчиков. По ключу выбирается функция.','The event type is the key in the handler object. The key selects the function.'):condition?tr('Сравнение type с ожидаемым типом выбирает одно из двух сообщений.','Comparing type with the expected type selects one of the two messages.'):tr('Функция читает '+fieldPath+' переданного объекта.','The function reads '+fieldPath+' from the supplied object.');
 const exampleInput=target?'{ type: "click", target: { id: "'+writeValue+'" } }':'{ type: "'+writeValue+'" }';
 const note=dispatch?tr('В объекте обработчиков ключи — названия событий, а значения — функции. Для объекта с type равным click выбирается функция, записанная под ключом click.','A handler object maps event names to functions. For an event with type click, choose the function stored under the click key.'):condition?tr('Поле type помогает выбрать ответ. Если тип совпал с ожидаемым, верни первое сообщение. Для остальных типов верни второе.','The type field determines the response. Return the first message for the expected type and the second message for other types.'):target&&!/\btarget\.id\b/u.test(objectNote)
  ?tr('В этом примере target — вложенный объект, а id хранит имя элемента.','In this example target is a nested object, and id stores the element name.')
  :objectNote;
 const errorNote=dispatch
  ?tr('Для unregistered в объекте нет функции. Поиск возвращает undefined, и попытка его вызвать даёт TypeError.','The object has no function for unregistered. The lookup returns undefined, and calling it throws TypeError.')
  :target
  ?tr('Значение target равно null. Чтение его свойства id вызывает TypeError.','The target is null. Reading its id property throws a TypeError.')
  :tr('У null нет свойства type. Попытка его прочитать вызывает TypeError.','null has no type property. Trying to read it causes a TypeError.');
 const pair=(label,type)=>`${label} → ${type}`;
 const a=tr('Пример A','Example A'),b=tr('Пример B','Example B');
 const items=[
  choice('single-choice',tr('Предскажи вывод','Predict the output'),tr('Что выведет этот код?','What does this code print?')+'\n\n'+reading.reference,
   fieldRead,[first,second,'undefined'],[0]),
  choice('multiple-choice',tr('Сопоставь примеры с выводом','Match examples to their output'),tr('Выбери два верных соответствия.','Select the two correct matches.')+'\n\n'+a+':\n'+reading.reference+'\n\n'+b+':\n'+reading.probe.code,
   fieldRead,[pair(a,first),pair(a,second),pair(b,first),pair(b,second)],[0,3]),
  choice('find-error',tr('Найди ошибку','Find the error'),tr('Какой фрагмент завершится ошибкой?','Which snippet fails when run?'),
   errorNote,[reading.reference,reading.probe.code,reading.errorCase],[2]),
  item('repair-code',tr('Исправь обработчик','Fix the handler'),dispatch
   ?tr('Исправь handleEvent(event, handlers). Она должна вернуть обработчик, соответствующий event.type. Сайт передаст разные события и сам вызовет возвращённую функцию.','Fix handleEvent(event, handlers) so it returns the handler for event.type. The site will supply different events and call the returned function.')
   :(condition
   ?tr('Исправь функцию. Для submit верни сообщение об отправке, для других типов — сообщение об ожидании. Не меняй два вызова.','Fix the function so submit returns the submission message and other types return the waiting message. Keep both calls.')
   :tr('Исправь функцию так, чтобы она возвращала '+fieldPath+' переданного объекта.','Fix the function so it returns '+fieldPath+' from the supplied object.'))+'\n\n'+outputLabel+':\n'+repairValue+'\n',
   fieldRead,[],[],repair.starter),
  item('write-code',tr('Напиши обработчик','Write a handler'),dispatch
   ?tr('Напиши handleEvent(event, handlers). По event.type выбери обработчик, вызови его и верни результат. Сайт сам передаст событие и объект функций.','Write handleEvent(event, handlers). Select the handler for event.type, call it, and return its result. The site supplies the event and the handler object.')
   :(condition
   ?tr('Напиши функцию с объектом события и ожидаемым типом. Если type совпал, верни «'+writeCases[0].match+'», иначе верни «'+writeCases[0].other+'». Вызови её для keydown и keyup с ожидаемым типом keydown и выведи оба результата по порядку.',
    'Write a function that takes an event object and an expected type. If type matches, return "'+writeCases[0].match+'". Otherwise return "'+writeCases[0].other+'". Call it for keydown and keyup with keydown as the expected type and print both results in order.')
   :tr('Напиши функцию, которая принимает объект события и возвращает '+fieldPath+'. Вызови её с объектом '+exampleInput+' и выведи результат.','Write a function that takes an event object and returns '+fieldPath+'. Call it with '+exampleInput+' and print the result.'))+'\n\n'+outputLabel+':\n'+writeValue+'\n',
   dispatch?tr('После выбора вызови обработчик и верни то, что он вернул.','Call the selected handler and return its result.')
    :tr('Передай объект в функцию и выведи возвращённое значение.','Pass the object into the function and print its return value.')),
 ];
 const application=dispatch
  ? {id:'invoke-selected',title:tr('Вызов выбранной функции','Invoking the selected function'),
    body:tr('Выбор возвращает саму функцию. Дополнительные скобки после вызова выбора запускают её. Во втором примере ключ focus выбирает другой обработчик.','The lookup returns a function. The extra parentheses after the selector call invoke it. In the second example, the focus key selects a different handler.'),
    explanation:fieldRead}
  :condition
  ? {id:'other-type',title:tr('Когда тип не совпадает','When the type does not match'),
    body:tr('Во втором вызове приходит focus, а функция ждёт click. Условие ложно, поэтому она возвращает запасное сообщение.','The second call supplies focus while the function expects click. The comparison is false, so the function returns the fallback message.'),
    explanation:fieldRead}
  : target
  ? {id:'target-data',title:tr('Один тип, разные цели','Same type, different targets'),
    body:tr('В обоих вызовах type равен click. Меняется только id внутри target, поэтому функция выводит разные имена элементов.','Both calls have the same click type. Only the id inside target changes, so the function prints different element names.'),
    explanation:tr('Сначала функция получает target, затем читает id внутри него.','The function reads target first, then takes its id.')}
  : {id:'direct-call',title:tr('Прямой вызов','A direct call'),
    body:tr('В браузере обработчик получает объект события при срабатывании события. Здесь мы сами создаём обычный объект и передаём его функции в Node.js.','A browser passes an event object to its handler when the event fires. Here we create a plain object and pass it to the function ourselves in Node.js.'),
    explanation:tr('Второй объект даёт другой вывод при той же функции.','The second object produces different output using the same function.')};
 const sections=[
  {id:'event-object',title:tr('Событие как объект','An event as an object'),body:note,example:reading.reference,explanation:fieldRead},
  {...application,example:reading.probe.code},
 ];
 const checks=[['repair-code',repair.reference,repairValue],['write-code',write.reference,writeValue]].map(([activityId,reference,output])=>{
  if(dispatch){
   const mode=activityId==='repair-code'?'select':'call';
   const samples=mode==='select'?repairCases:writeCases;
   const cases=samples.map(({type,handlers})=>({type,messages:handlers}));
   return {activityId,reference,requirement:nodeEventHandler,
    incorrect:'function handleEvent() { return '+JSON.stringify(samples[0].handlers[samples[0].type])+'; }',
    tests:[{stdin:JSON.stringify({mode,cases}),stdout:output+'\n'}]};
  }
  const tests=[{stdin:'',stdout:output+'\n'}];
  return {activityId,reference,incorrect:negativeProbe('javascript',reference,tests),tests};
 });
 const content=checkedMaterial({lesson:{title,sections,sources:[],practice:{kind:'model-review-v1',language:context.learningRequest.subject.title,
  activitySet:{version:1,items},verification:{language:'javascript',checks}}}},context);
 for(const check of checks)for(const code of [reading.reference,reading.probe.code,reading.errorCase,repair.starter]){
  if(hasWriteSolution({kind:'write-code',prompt:code},check))throw new Error('Hidden code-task reference appears before help');
 }
 await inspectMaterialExecution(content,execute,signal,{errorChoices:true});
 return content;
}
