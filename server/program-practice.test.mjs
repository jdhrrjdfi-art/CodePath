import { listenForHttpTests } from './test-http.mjs';
import { afterEach, expect, it, vi } from 'vitest';
import { createTutorServer } from './app.mjs';
const servers=[];
afterEach(async()=>{await Promise.all(servers.splice(0).map(server=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})));});
async function endpoint(respond) {
  const server=createTutorServer({provider:{kind:'local',respond}});servers.push(server);
  await listenForHttpTests(server);
  const base='http://127.0.0.1:'+server.address().port;
  const status=await fetch(base+'/api/tutor/status').then(response=>response.json());
  return body=>fetch(base+'/api/tutor',{method:'POST',headers:{Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':status.session},body:JSON.stringify({consent:true,languageId:'python',question:'Controlled contract test, not live AI',facts:[],completedLessonIds:[],...body})});
}
it('restricts generated forms to the accepted difficulty and rejects invalid preference metadata before provider use',async()=>{
  const respond=vi.fn(async()=>({skillId:'python.variables',templateId:'variable.timeline',templateVersion:2,parameters:{text:null,a:2,b:5,c:null,operation:null,situation:'points'}}));
  const send=await endpoint(respond);
  const body={intent:'exercise-variant',skillId:'python.variables',programStep:{action:'practice',difficulty:'intro'}};
  expect((await send(body)).status).toBe(502);
  expect(respond.mock.calls[0][0].allowedTemplates).not.toContain('variable.timeline');
  expect((await send({...body,programStep:{action:'review',difficulty:'basic'}})).status).toBe(200);
  expect((await send({...body,templateId:'variable.timeline'})).status).toBe(400);
  expect((await send({...body,programStep:{action:'diagnose',difficulty:'basic'}})).status).toBe(400);
  expect((await send({...body,programStep:{action:'learn',difficulty:'intro',run:'untrusted'}})).status).toBe(400);
  expect(respond).toHaveBeenCalledTimes(2);
});
it('separates preparation from completion/mastery, validates its language and permits only registered ready recommendations',async()=>{
  const respond=vi.fn(async()=>({text:'Можно попробовать переменные после практики print; это не оценка владения всем навыком.',recommendations:[{skillId:'python.variables',lessonId:'python-variables',reason:'Есть подготовительная практика',evidenceIds:[]}]}));
  const send=await endpoint(respond);
  const request={intent:'recommend',preparedLessonIds:['python-first-program']};
  expect((await send(request)).status).toBe(200);
  expect(respond.mock.calls[0][0].completedLessonIds).toEqual([]);
  expect(respond.mock.calls[0][0].preparedLessonIds).toEqual(['python-first-program']);
  expect(respond.mock.calls[0][0].preparationNote).toContain('не является');
  for(const preparedLessonIds of [['hello-web'],['python-files'],['python-first-program','python-first-program']])expect((await send({...request,preparedLessonIds})).status).toBe(400);
  expect((await send({intent:'recommend'})).status).toBe(502);
});
it('can propose following preparation without faking an authored completion or granting transfer difficulty',async()=>{
  let difficulty='intro';
  const send=await endpoint(async()=>({summary:'Controlled next step',explanationStyle:'examples',targetSkillId:null,steps:[{skillId:'python.variables',action:'learn',difficulty,practiceCount:3,reason:'Подготовка по print',evidenceIds:[]}]}));
  const request={intent:'program-plan',startingPoint:'evidence',preparedLessonIds:['python-first-program'],programFacts:[]};
  expect((await send(request)).status).toBe(200);difficulty='transfer';
  expect((await send(request)).status).toBe(502);
});
