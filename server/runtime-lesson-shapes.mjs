const object=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const text=maxLength=>({type:'string',minLength:1,maxLength});
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const fields=(value,limits)=>exact(value,Object.keys(limits))&&Object.entries(limits).every(([key,max])=>typeof value[key]==='string'&&value[key].trim()&&value[key].length<=max);
const inputLinesSchema={type:'array',minItems:0,maxItems:8,items:{type:'string',maxLength:120}};
function linesInput(lines){
 if(!Array.isArray(lines)||lines.length>8||lines.some(line=>typeof line!=='string'||line.length>120||/[\r\n\x00]/.test(line)))throw new Error('Invalid physical input lines');
 return lines.length?lines.join('\n')+'\n':'';
}
const codeLines={type:'array',minItems:1,maxItems:16,items:{type:'string',maxLength:300}};
const goalSchema=stdin=>object({title:text(120),prompt:text(450),givens:text(250),inputLines:{...inputLinesSchema,minItems:stdin?1:0,maxItems:stdin?8:0},stdout:text(300),additionalTests:{type:'array',minItems:stdin?1:0,maxItems:stdin?2:0,items:object({inputLines:inputLinesSchema,stdout:text(300)})}});
function sourceLines(value,maxLength){
 if(!Array.isArray(value)||value.length<1||value.length>16||value.some(line=>typeof line!=='string'||line.length>300||/[\r\n]/.test(line)))throw new Error('Invalid physical source lines');
 const code=value.join('\n');if(!code.trim()||code.length>maxLength)throw new Error('Invalid physical source size');return code;
}
const sectionSchema=object({title:text(150),body:text(1000),explanation:text(500)});
const questionSchema=object({title:text(120),prompt:text(350),explanation:text(450)});
function validateGoal(goal,stdin){
 if(!exact(goal,['title','prompt','givens','inputLines','stdout','additionalTests'])||!fields({title:goal.title,prompt:goal.prompt,givens:goal.givens,stdout:goal.stdout},{title:120,prompt:450,givens:250,stdout:300})||!Array.isArray(goal.additionalTests)||goal.additionalTests.length<(stdin?1:0)||goal.additionalTests.length>(stdin?2:0)||goal.additionalTests.some(test=>!exact(test,['inputLines','stdout'])||typeof test.stdout!=='string'||!test.stdout.trim()||test.stdout.length>300))throw new Error('Invalid fixed runtime lesson goal');
 const tests=[{stdin:linesInput(goal.inputLines),stdout:goal.stdout},...goal.additionalTests.map(test=>({stdin:linesInput(test.inputLines),stdout:test.stdout}))];
 if(tests.some(test=>Boolean(test.stdin)!==Boolean(stdin)))throw new Error('Invalid fixed runtime lesson input mode');
 if(new Set(tests.map(test=>test.stdin)).size!==tests.length)throw new Error('Invalid fixed runtime lesson goal');
 return structuredClone({title:goal.title,prompt:goal.prompt,givens:goal.givens,tests});
}
const sourceKey=code=>code.replaceAll('\r\n','\n').trimEnd();


export {object,text,exact,fields,inputLinesSchema,linesInput,codeLines,goalSchema,sourceLines,sectionSchema,questionSchema,validateGoal,sourceKey};
