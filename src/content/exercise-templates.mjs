import { buildCreatorExercise, validateCreatorSpec, creatorTemplateIds } from './creator-templates.mjs';
import { calculationRule, numeric, operation } from './calculation-contracts.mjs';
const legacyTemplateIds = ['print.text','print.two-lines','variable.text','variable.number','variable.update','arithmetic.binary','arithmetic.grouped'];
export const templateIds = [...legacyTemplateIds, ...creatorTemplateIds];
export const templateSkill = id => id.startsWith('print.') ? 'python.print' : id.startsWith('variable.') ? 'python.variables' : id.startsWith('arithmetic.') ? 'python.arithmetic' : null;
const parameterKeys = ['text','a','b','c','operation','situation'];
const situations = ['greeting','plans','story','city','book','points','items','pages'];
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const integer = value => Number.isInteger(value) && Math.abs(value) <= 100;
export function validateVariantSpec(spec, expectedSkillId) {
  if (spec?.templateVersion === 2) return validateCreatorSpec(spec, expectedSkillId);
  if (!exactKeys(spec,['skillId','templateId','templateVersion','parameters']) || spec.skillId !== expectedSkillId || spec.templateVersion !== 1 ||
    !legacyTemplateIds.includes(spec.templateId) || templateSkill(spec.templateId) !== expectedSkillId || !exactKeys(spec.parameters,parameterKeys)) throw new Error('Недопустимый шаблон или навык');
  const params=spec.parameters;
  if (!situations.includes(params.situation)) throw new Error('Неизвестная ситуация');
  const used = { 'print.text':['text'], 'print.two-lines':[], 'variable.text':['text'], 'variable.number':['a'], 'variable.update':['a','b'], 'arithmetic.binary':['a','b','operation'], 'arithmetic.grouped':['a','b','c'] }[spec.templateId];
  for(const key of parameterKeys.filter(key=>key!=='situation'&&!used.includes(key))) if(params[key] !== null) throw new Error('Лишний параметр');
  if(used.includes('text') && (typeof params.text !== 'string' || !params.text.trim() || params.text !== params.text.trim() || params.text.length > 80 || /[\u0000-\u001f\u007f]/.test(params.text))) throw new Error('Нужен короткий обычный текст');
  for(const key of ['a','b','c'].filter(key=>used.includes(key))) if(!integer(params[key])) throw new Error('Недопустимое число');
  if(spec.templateId==='arithmetic.binary' && (!['+','-','*','/'].includes(params.operation) || (params.operation==='/'&&params.b===0))) throw new Error('Недопустимое действие');
  if(spec.templateId==='variable.update' && params.a===params.b) throw new Error('Значение должно измениться');
  const allowed = spec.templateId==='print.text' ? ['greeting','plans'] : spec.templateId==='print.two-lines' ? ['story','plans'] : spec.templateId==='variable.text' ? ['city','book'] : spec.templateId==='variable.number' ? ['points','items','pages'] : spec.templateId==='variable.update' ? ['points','items'] : ['items','pages'];
  if(!allowed.includes(params.situation)) throw new Error('Ситуация не соответствует шаблону');
  return { skillId:spec.skillId,templateId:spec.templateId,templateVersion:1,parameters:Object.fromEntries(parameterKeys.map(key=>[key,params[key]])) };
}
export function variantSchema(skillId, allowedTemplates = templateIds) {
  return { type:'object',additionalProperties:false,required:['skillId','templateId','templateVersion','parameters'],properties:{
    skillId:{type:'string',enum:[skillId]},templateId:{type:'string',enum:templateIds.filter(id=>templateSkill(id)===skillId && allowedTemplates.includes(id))},templateVersion:{type:'integer',enum:[1,2]},
    parameters:{type:'object',additionalProperties:false,required:parameterKeys,properties:{
      text:{type:['string','null']},a:{type:['integer','null']},b:{type:['integer','null']},c:{type:['integer','null']},
      operation:{type:['string','null'],enum:['+','-','*','/',null]},situation:{type:'string',enum:situations},
    }},
  }};
}
const parameters = values => ({text:null,a:null,b:null,c:null,operation:null,situation:'items',...values});
const prepared = [
  ['print.text',{text:'До новых открытий!',situation:'greeting'}],['print.two-lines',{situation:'plans'}],['print.text',{text:'Сегодня пробую Python.',situation:'plans'}],['print.two-lines',{situation:'story'}],
  ['variable.text',{text:'Казань',situation:'city'}],['variable.number',{a:42,situation:'points'}],['variable.update',{a:3,b:8,situation:'items'}],['variable.text',{text:'Маленький принц',situation:'book'}],['variable.number',{a:16,situation:'pages'}],['variable.update',{a:12,b:19,situation:'points'}],
  ['arithmetic.binary',{a:8,b:7,operation:'+',situation:'items'}],['arithmetic.grouped',{a:3,b:4,c:5,situation:'pages'}],['arithmetic.binary',{a:21,b:4,operation:'/',situation:'items'}],['arithmetic.binary',{a:9,b:6,operation:'*',situation:'items'}],
].map(([templateId,values])=>validateVariantSpec({skillId:templateSkill(templateId),templateId,templateVersion:1,parameters:parameters(values)},templateSkill(templateId)));
export const preparedSpecs = skillId => prepared.filter(spec=>spec.skillId===skillId);
export const variantFingerprint = spec => JSON.stringify(validateVariantSpec(spec,spec.skillId));
export function buildVariantExercise(input, id) {
  if (input?.templateVersion === 2) return buildCreatorExercise(input, id);
  const spec=validateVariantSpec(input,input.skillId), params=spec.parameters;
  const subject={city:'название города',book:'название книги',points:'очки игрока',items:'количество товаров',pages:'количество страниц'}[params.situation] ?? 'значение';
  let prompt,rule,example,title;
  if(spec.templateId==='print.text') {title='Сообщение в консоли';prompt='Выведи через print() ровно такой текст: «'+params.text+'». Одной строкой.';rule={kind:'fixed',expected:params.text};example='print('+JSON.stringify(params.text)+')';}
  if(spec.templateId==='print.two-lines') {title=params.situation==='story'?'Короткая история':'Два маленьких плана';prompt=params.situation==='story'?'Придумай начало истории и то, что случилось дальше. Выведи две свои непустые строки двумя командами print().':'Придумай два небольших плана на завтра. Выведи каждый отдельной командой print(). Текст выбираешь ты.';rule={kind:'two-lines'};example='print("Нашёл старую карту")\nprint("Отправился искать озеро")';}
  if(spec.templateId==='variable.text') {title='Запомни '+subject;prompt='Сохрани '+subject+' «'+params.text+'» в переменной с понятным именем. Выведи её значение, не имя в кавычках.';rule={kind:'variable',expected:params.text};example='value = '+JSON.stringify(params.text)+'\nprint(value)';}
  if(spec.templateId==='variable.number') {title='Число под именем';prompt='Сохрани '+subject+' ('+params.a+') как число в переменной. Выведи значение одной строкой без подписи.';rule={kind:'variable',expected:params.a};example='value = '+params.a+'\nprint(value)';}
  if(spec.templateId==='variable.update') {title='Обнови сохранённое значение';prompt='Сначала сохрани '+subject+' ('+params.a+') в переменной. Затем замени значение этой же переменной на '+params.b+' и выведи обновлённое число без подписи.';rule={kind:'variable',expected:params.b,initial:params.a};example='value = '+params.a+'\nvalue = '+params.b+'\nprint(value)';}
  if(spec.templateId==='arithmetic.binary') {title='Один небольшой расчёт';prompt='Поручи Python вычислить '+params.a+' '+params.operation+' '+params.b+'. Выведи только полученное число, не готовый ответ в кавычках.';const expected=params.operation==='+'?params.a+params.b:params.operation==='-'?params.a-params.b:params.operation==='*'?params.a*params.b:params.a/params.b;rule=calculationRule(operation(params.operation,numeric(params.a),numeric(params.b)));example='print('+params.a+' '+params.operation+' '+params.b+')';}
  if(spec.templateId==='arithmetic.grouped') {title='Важен порядок';prompt='Вычисли сумму '+params.a+' и '+params.b+', затем умножь её на '+params.c+'. Пусть Python выполнит действия и выведет число без подписи.';rule=calculationRule(operation('*',operation('+',numeric(params.a),numeric(params.b)),numeric(params.c)));example='print(('+params.a+' + '+params.b+') * '+params.c+')';}
  const variable=spec.skillId==='python.variables', arithmetic=spec.skillId==='python.arithmetic';
  return {id,title,prompt,objectives:[prompt],starter:'',rule,printCalls:rule.kind==='two-lines'?2:1,
    success:'Вариант решён. Это отдельная практика: результат основного урока не изменён.',
    example,similarExample:variable?'city = "Омск"\nprint(city)':arithmetic?'print((2 + 4) * 3)':'print("Доброе утро!")',
    solutionExplanation:variable?'Переменная хранит значение под именем. print читает это имя без кавычек. Повторное присваивание меняет то, что хранится. Имена можно выбрать другие.':arithmetic?'Python вычисляет выражение над числами, а print показывает результат. Скобки задают порядок действий. Эквивалентный расчёт тоже подходит.':'print показывает текст внутри кавычек. Две отдельные команды обычно дают две строки.',
    hints:[variable?'Как связать значение с именем, а затем прочитать его?':arithmetic?'Какие действия нужны и в каком порядке? Числа пишутся без кавычек.':'Сколько строк просит условие? Вспомни print().',
      variable?'Похожий пример: city = "Омск", затем print(city) на следующей строке.':arithmetic?'Например, print((2 + 4) * 3) сначала сложит, затем умножит.':'Например, print("Доброе утро!") выводит одну строку.',
      spec.templateId==='variable.update'?'Сделай два присваивания одному имени: сначала исходное число, потом новое. После этого выведи значение имени.':variable?'Сначала присвой значение своему имени. На следующей строке передай имя в print без кавычек.':arithmetic?'Запиши выражение в print, проверь знаки и скобки, затем сравни результат с условием.':'Помести свою фразу в одинаковые кавычки внутри print(). Если строк две, напиши две отдельные команды.'],
  };
}
