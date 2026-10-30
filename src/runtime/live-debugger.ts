import { executionCatalog, type ExecutionInput } from './server-execution';
export interface DebugFrame{file:string;line:number;name:string;variables:{name:string;type:string;value:string}[]}
export interface DebugState{id:string;state:'queued'|'running'|'paused'|'terminated';version:number;reason?:string;frames:DebugFrame[];stdout:string;stderr:string;error?:string}
export class LiveDebugger{
  private id='';private receipt='';private session='';
  private headers(){return {'Content-Type':'application/json','X-CodePath-Session':this.session,'X-Execution-Receipt':this.receipt};}
  private async request(method:string,path:string,signal?:AbortSignal,body?:unknown):Promise<DebugState&{receipt?:string}>{
    const response=await fetch('/api/tutor/debuggers'+path,{method,headers:this.headers(),signal,cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw new Error('Живой отладчик недоступен или сеанс завершён');
    const text=await response.text();if(text.length>524288)throw new Error('Некорректный ответ отладчика');const value=JSON.parse(text);
    if(!/^[a-f0-9-]{36}$/.test(value.id)||!['queued','running','paused','terminated'].includes(value.state)||!Number.isSafeInteger(value.version)||value.version<0||!Array.isArray(value.frames)||value.frames.length>20||value.frames.some((frame:DebugFrame)=>typeof frame.file!=='string'||!Number.isInteger(frame.line)||frame.line<1||typeof frame.name!=='string'||!Array.isArray(frame.variables)||frame.variables.length>12||frame.variables.some(variable=>typeof variable.name!=='string'||typeof variable.type!=='string'||typeof variable.value!=='string'))||typeof value.stdout!=='string'||value.stdout.length>65536||typeof value.stderr!=='string'||value.stderr.length>65536||value.error!==undefined&&typeof value.error!=='string')throw new Error('Некорректное состояние отладчика');
    return value;
  }
  async start(project:ExecutionInput,breakpoints:number[],signal:AbortSignal){
    const catalog=await executionCatalog(signal);this.session=catalog.session;
    if(!catalog.languages.find(item=>item.id===project.language)?.debugger)throw new Error('Живой отладчик этого языка не подключён');
    const value=await this.request('POST','',signal,{project,breakpoints});
    if(!/^[-a-f0-9]{72}$/.test(value.receipt??''))throw new Error('Некорректный сеанс отладчика');
    this.id=value.id;this.receipt=value.receipt!;return value;
  }
  read(signal:AbortSignal){return this.request('GET','/'+this.id,signal);}
  command(command:string,signal:AbortSignal,lines?:number[]){return this.request('POST','/'+this.id,signal,{command,...(lines?{lines}:{})});}
  async close(){if(this.id)await this.request('DELETE','/'+this.id,AbortSignal.timeout(5000)).catch(()=>{});}
}
