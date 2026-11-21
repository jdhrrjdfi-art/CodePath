import {lessonFeatures} from './lesson-scope.mjs';
// Trusted parser only: submitted programs are stdin data, never executed here.
export const trustedPythonAnalyzer = String.raw`import ast, json
items = json.loads(input())
known = {'input', 'int', 'print'}
operators = {ast.Add:'add', ast.Sub:'subtract', ast.Mult:'multiply', ast.Div:'divide', ast.FloorDiv:'floor-divide', ast.Mod:'remainder', ast.Pow:'power', ast.MatMult:'matrix-multiply'}
def simple_value(node):
    if isinstance(node, ast.Constant):
        return type(node.value) in (str, int, float, bool, type(None))
    if isinstance(node, ast.Name):
        return node.id not in known
    if isinstance(node, ast.BinOp):
        return type(node.op) in operators and simple_value(node.left) and simple_value(node.right)
    if isinstance(node, ast.UnaryOp):
        return isinstance(node.op, (ast.UAdd, ast.USub)) and isinstance(node.operand, ast.Constant) and type(node.operand.value) in (int, float)
    if isinstance(node, ast.Call):
        return isinstance(node.func, ast.Name) and node.func.id in known and not node.keywords and all(simple_value(arg) for arg in node.args)
    return False
def simple_statement(node):
    if isinstance(node, ast.Expr): return simple_value(node.value)
    if isinstance(node, ast.Assign):
        return all(isinstance(target, ast.Name) and target.id not in known for target in node.targets) and simple_value(node.value)
    return False
feature_nodes={'If':['branch'],'IfExp':['branch'],'For':['loop'],'While':['loop'],'AsyncFor':['loop','async'],'FunctionDef':['function'],'AsyncFunctionDef':['function','async'],'Lambda':['function'],'ClassDef':['class'],'Try':['exception'],'TryStar':['exception'],'Raise':['exception'],'With':['context-manager'],'AsyncWith':['context-manager','async'],'ListComp':['comprehension'],'SetComp':['comprehension'],'DictComp':['comprehension'],'GeneratorExp':['comprehension'],'Compare':['comparison'],'BoolOp':['boolean-logic'],'Not':['boolean-logic'],'Import':['import'],'ImportFrom':['import'],'Match':['pattern-match'],'Await':['async'],'Yield':['generator'],'YieldFrom':['generator'],'NamedExpr':['assignment-expression'],'Attribute':['attribute-access'],'Subscript':['indexing'],'JoinedStr':['string-formatting'],'List':['collection-literal'],'Tuple':['collection-literal'],'Set':['collection-literal'],'Dict':['collection-literal']}
results=[]
for item in items:
    try:
        tree=ast.parse(item['source'])
        nodes=list(ast.walk(tree))
        calls=[node for node in nodes if isinstance(node,ast.Call)]
        sites=sum(isinstance(node.func,ast.Name) and node.func.id=='input' for node in calls)
        results.append({'id':item['id'],'syntax':True,'features':sorted({feature for node in nodes for feature in feature_nodes.get(type(node).__name__,[])}),'arithmetic':sorted({operators[type(node.op)] for node in nodes if isinstance(node,ast.BinOp) and type(node.op) in operators}),'namedCalls':sorted({node.func.id for node in calls if isinstance(node.func,ast.Name)}),'indirectCalls':any(not isinstance(node.func,ast.Name) for node in calls),'reboundBuiltins':any(isinstance(node,ast.Name) and isinstance(node.ctx,ast.Store) and node.id in known for node in nodes),'syntacticInputCallSites':sites,'linearInputCallCount':sites if all(simple_statement(node) for node in tree.body) else None})
    except SyntaxError:
        results.append({'id':item['id'],'syntax':False,'linearInputCallCount':None})
print(json.dumps(results))`;

const operationNames=new Set(['add','subtract','multiply','divide','floor-divide','remainder','power','matrix-multiply']);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const uniqueStrings=(value,max)=>Array.isArray(value)&&value.length<=max&&value.every(item=>typeof item==='string'&&item.length>0&&item.length<=200)&&new Set(value).size===value.length;
const unavailable=()=>Object.assign(new Error('Python source analysis unavailable'),{code:'EXECUTION_UNAVAILABLE'});
export async function inspectPythonSourceFacts(sources,execute,signal){
 signal.throwIfAborted();
 if(!Array.isArray(sources)||sources.length<1||sources.length>12||sources.some(source=>typeof source!=='string'||!source.trim()||source.length>2000))throw new Error('Invalid source-analysis batch');
 const stdin=JSON.stringify(sources.map((source,index)=>({id:String(index),source})))+'\n';
 if(stdin.length>16000)throw new Error('Source-analysis batch limit exceeded');
 let result;
 try{result=await execute({language:'python',entry:'main.py',files:{'main.py':trustedPythonAnalyzer},stdin},signal);}catch(error){if(signal.aborted)throw signal.reason;throw unavailable();}
 signal.throwIfAborted();
 if(result?.status!=='success'||typeof result.stdout!=='string'||result.stdout.length>50000)throw unavailable();
 let facts;try{facts=JSON.parse(result.stdout);}catch{throw unavailable();}
 if(!Array.isArray(facts)||facts.length!==sources.length)throw unavailable();
 for(let index=0;index<facts.length;index++){
  const fact=facts[index];
  if(fact?.id!==String(index)||typeof fact.syntax!=='boolean')throw unavailable();
  if(!fact.syntax){if(!exact(fact,['id','syntax','linearInputCallCount'])||fact.linearInputCallCount!==null)throw unavailable();continue;}
  if(!exact(fact,['id','syntax','features','arithmetic','namedCalls','indirectCalls','reboundBuiltins','syntacticInputCallSites','linearInputCallCount'])||!uniqueStrings(fact.features,18)||fact.features.some(name=>!lessonFeatures.includes(name))||!uniqueStrings(fact.arithmetic,8)||fact.arithmetic.some(name=>!operationNames.has(name))||!uniqueStrings(fact.namedCalls,100)||typeof fact.indirectCalls!=='boolean'||typeof fact.reboundBuiltins!=='boolean'||!Number.isInteger(fact.syntacticInputCallSites)||fact.syntacticInputCallSites<0||fact.syntacticInputCallSites>1000||fact.linearInputCallCount!==null&&fact.linearInputCallCount!==fact.syntacticInputCallSites)throw unavailable();
  if(fact.linearInputCallCount!==null&&(fact.indirectCalls||fact.reboundBuiltins))throw unavailable();
 }
 // Facts are static. Only a successful execution of unchanged source can support
 // saying that a conservative linear input-call count was actually consumed.
 return structuredClone(facts);
}
