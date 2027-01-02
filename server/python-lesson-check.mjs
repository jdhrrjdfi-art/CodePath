// Private checks for host-built beginner examples only. No learner programs,
// model source drafts, filesystem or general-purpose execution endpoint.
import {loadPyodide} from 'pyodide';
import {variableOutputMissing} from '../src/content/runtime-practice.mjs';

let interpreter;
async function init(){
  const py=await loadPyodide();
  return py.runPython(`
import ast, io, contextlib, json
def check(source, require_variable):
    out = io.StringIO()
    try:
        tree = ast.parse(source)
        assigned = set()
        uses_variable = False
        if not 1 <= len(tree.body) <= 4:
            raise ValueError("Unexpected statement count")
        for statement in tree.body:
            if isinstance(statement, ast.Assign) and len(statement.targets)==1 and isinstance(statement.targets[0],ast.Name):
                name = statement.targets[0].id
                if name=="print" or not isinstance(statement.value,ast.Constant) or type(statement.value.value) not in (int,str):
                    raise ValueError("Expected a literal assignment")
                assigned.add(name)
            elif isinstance(statement,ast.Expr) and isinstance(statement.value,ast.Call):
                call=statement.value
                if not isinstance(call.func,ast.Name) or call.func.id!="print" or call.keywords or len(call.args)!=1:
                    raise ValueError("Expected print")
                arg=call.args[0]
                if isinstance(arg,ast.Name):
                    uses_variable |= arg.id in assigned
                elif not isinstance(arg,ast.Constant) or type(arg.value) not in (int,str):
                    raise ValueError("Expected a literal or variable")
            else:
                raise ValueError("Unsupported example")
        if require_variable and not uses_variable:
            return json.dumps(["error","","${variableOutputMissing}"])
        with contextlib.redirect_stdout(out):
            exec(compile(tree,"main.py","exec"),{"__builtins__":{},"print":print})
        return json.dumps(["success",out.getvalue(),""])
    except (SyntaxError,NameError) as error:
        return json.dumps(["error","",type(error).__name__])
check
`);
}

export function pythonLessonCheck(){
  return async ({language,entry,files,stdin},signal)=>{
    signal.throwIfAborted();
    const requirement=Object.hasOwn(files,'answer.py');
    const source=files[requirement?'answer.py':entry];
    if(language!=='python'||entry!=='main.py'||stdin||typeof source!=='string'||source.length>1500)
      throw new Error('Unsupported Python lesson example');
    const run=await (interpreter??=init().catch(error=>{interpreter=null;throw error;}));
    signal.throwIfAborted();
    const [status,stdout,stderr]=JSON.parse(run(source,requirement));
    return {status,stdout,stderr,exitCode:status==='success'?0:1};
  };
}
