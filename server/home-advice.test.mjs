import {expect,it,afterEach} from 'vitest';
import {adviceRequest,adviceResponse,adviceSpecification} from '../src/content/home-advice.mjs';
import {createTutorServer} from './app.mjs';
const request={candidates:[{id:'program:lesson',title:'Python: первая программа'}],facts:[]};
const servers=[];afterEach(async()=>{for(const server of servers.splice(0)){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}});
it('accepts only bounded aggregate facts and existing distinct candidate actions',()=>{
 expect(adviceRequest(request)).toEqual(request);
 expect(()=>adviceRequest({...request,source:'private code'})).toThrow();
 expect(()=>adviceRequest({...request,facts:[{title:'Topic',attempts:1,passed:0,independent:0,assisted:0,quizMistakes:0,source:'private code'}]})).toThrow();
 expect(()=>adviceResponse({advice:[{id:'https://other',reason:'Elsewhere'}]},request)).toThrow();
 expect(()=>adviceResponse({advice:[{id:'program:lesson',reason:'Continue'},{id:'program:lesson',reason:'Repeat'}]},request)).toThrow();
 expect(adviceSpecification(request).schema.properties.advice.maxItems).toBe(3);
});
it('aborts background advice for foreground work without releasing the newer work lease',async()=>{
 let backgroundStarted=false,foregroundStarted=false,release;
 const provider={kind:'local',respond:async(context,signal)=>{
  if(context.intent==='home-advice'){backgroundStarted=true;await new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true});});}
  foregroundStarted=true;await new Promise(resolve=>{release=resolve;});return {text:'Продолжай практику',recommendations:[]};
 }};
 const server=createTutorServer({provider,hourlyLimit:100,dailyLimit:100});servers.push(server);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;const status=await fetch(base+'/api/tutor/status').then(response=>response.json());
 const send=body=>fetch(base+'/api/tutor',{method:'POST',headers:{Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':status.session},body:JSON.stringify({consent:true,question:'Next step',completedLessonIds:[],...body})});
 const background=send({intent:'home-advice',languageId:'dynamic',adviceRequest:request});while(!backgroundStarted)await new Promise(resolve=>setTimeout(resolve,1));
 const foreground=send({intent:'help',languageId:'python'});while(!foregroundStarted)await new Promise(resolve=>setTimeout(resolve,1));
 expect((await background).status).toBe(502);
 expect((await send({intent:'help',languageId:'python'})).status).toBe(429);
 release();expect((await foreground).status).toBe(200);
});
