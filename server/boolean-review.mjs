const aliases = new Map(Object.entries({
  'и':'and', '∧':'and', '&&':'and',
  'или':'or', '∨':'or', '||':'or',
  'не':'not', '¬':'not', '!':'not',
  'истина':'true', '1':'true', 'ложь':'false', '0':'false',
}));
const conjunctionTask = /^(?:Запиши логическое выражение с переменными ([a-z][0-9]*) и ([a-z][0-9]*)\. Оно должно быть истинным только когда обе переменные истинны\.|Write a Boolean expression with variables ([a-z][0-9]*) and ([a-z][0-9]*)\. It should be true exactly when both variables are true\.)$/iu;
const russianEqualityTask = 'Запиши исправленное равенство. Слева оставь ИСТИНА ИЛИ ЛОЖЬ и измени только значение справа.';
const englishEqualityTask = 'Write the corrected equality. Keep TRUE OR FALSE on the left and change only the value on the right.';
export const booleanEqualityTask = locale => locale === 'ru' ? russianEqualityTask : englishEqualityTask;

function tokensFor(source) {
  if (source.length > 240) return null;
  const tokens = source.match(/[a-zа-яё][a-zа-яё0-9]*|&&|\|\||[()!¬∧∨01]/giu);
  if (!tokens || tokens.join('') !== source.replace(/\s+/gu,'')) return null;
  return tokens.map(token=>{
    const lower=token.toLowerCase();
    return aliases.get(lower) ?? lower;
  });
}

function truthMask(tokens, left, right) {
  let cursor=0;
  const readValue=()=>{
    const token=tokens[cursor++];
    if(token==='not'){
      const value=readValue();
      return value===null?null:15^value;
    }
    if(token==='('){
      const value=readOr();
      return tokens[cursor++]===')'?value:null;
    }
    if(token==='true')return 15;
    if(token==='false')return 0;
    if(token===left)return 12;
    if(token===right)return 10;
    return null;
  };
  const chain=(operator,read,combine)=>{
    let value=read();
    while(value!==null&&tokens[cursor]===operator){
      cursor++;
      const next=read();
      value=next===null?null:combine(value,next);
    }
    return value;
  };
  const readAnd=()=>chain('and',readValue,(a,b)=>a&b);
  const readOr=()=>chain('or',readAnd,(a,b)=>a|b);
  const value=readOr();
  return cursor===tokens.length?value:null;
}

export function booleanReviewFacts(review) {
  if(!review)return null;
  const {prompt,code}=review;
  if(prompt===russianEqualityTask||prompt===englishEqualityTask){
    const parts=code.split('=');
    if(parts.length!==2)return null;
    const left=tokensFor(parts[0]), right=tokensFor(parts[1]);
    if(!left||!right||right.length!==1||!['true','false'].includes(right[0]))return null;
    const leftPreserved=left.join(' ')==='true or false';
    return {kind:'boolean-equality',leftPreserved,passed:leftPreserved&&right[0]==='true'};
  }
  const task=conjunctionTask.exec(prompt);
  if(!task)return null;
  const [left,right]=task.slice(1).filter(Boolean);
  if(left.toLowerCase()===right.toLowerCase())return null;
  const tokens=tokensFor(code);
  if(!tokens)return null;
  const actual=truthMask(tokens,left.toLowerCase(),right.toLowerCase());
  if(actual===null)return null;
  const differing=actual^8;
  const row=[0,1,2,3].find(index=>Boolean(differing&(1<<index)));
  return {
    kind:'truth-table',passed:row===undefined,
    counterexample:row===undefined?null:{left,leftValue:Boolean(row&2),right,rightValue:Boolean(row&1),actual:Boolean(actual&(1<<row)),expected:row===3},
  };
}

export function settleBooleanReview(answer, context) {
  const facts=booleanReviewFacts(context.review);
  if(!facts)return answer;
  const ru=context.locale!=='en';
  const tr=(russian,english)=>ru?russian:english;
  let feedback;
  if(facts.kind==='boolean-equality'){
    feedback=!facts.leftPreserved
      ? tr('Левая часть изменилась. Сохрани исходное выражение слева.', 'The left side changed. Keep the original expression on the left.')
      : facts.passed
        ? tr('Равенство верно. Обе части дают ИСТИНА.', 'The equality is correct. Both sides evaluate to TRUE.')
        : tr('Левая часть истинна. Проверь значение справа.', 'The left side is true. Check the value on the right.');
  }else if(facts.passed){
    feedback=tr('По таблице истинности выражение верно для всех четырёх сочетаний.', 'The truth table matches the task for all four combinations.');
  }else{
    const {left,leftValue,right,rightValue,actual,expected}=facts.counterexample;
    const label=value=>value?tr('ИСТИНА','TRUE'):tr('ЛОЖЬ','FALSE');
    const inputs=left+' = '+label(leftValue)+', '+right+' = '+label(rightValue);
    feedback=tr('При '+inputs+' выражение даёт '+label(actual)+', а по условию нужно '+label(expected)+'.',
      'For '+inputs+' the expression gives '+label(actual)+'. The task requires '+label(expected)+'.');
  }
  return {passed:facts.passed,feedback};
}
