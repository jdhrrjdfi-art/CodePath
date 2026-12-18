import {expect,it,vi} from 'vitest';
import {ServiceRouter} from './service-router.mjs';
import {modelCost} from './ai-budget.mjs';

const answer = {text:'Open the editor and write your first line.'};
const content = JSON.stringify(answer);
const completion = {
  id:'chatcmpl-lesson-12',object:'chat.completion',created:1780000000,model:'course-model',
  choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],
};
const input = {owner:'learner',language:'python',intent:'curriculum-material',args:{
  max_tokens:250,messages:[{role:'system',content:'Return JSON'},{role:'user',content:'A first Python lesson'}],
}};

it.each([['standard',completion],['nested',{response:completion}]])(
  'does not count %s completion metadata as generated lesson text without provider output usage', async (_,response)=>{
    const run=vi.fn(async()=>response);
    const router=new ServiceRouter({AI:{run}});
    const result=await router.infer(input,new AbortController().signal);
    expect(result.response).toEqual(answer);
    expect(run).toHaveBeenCalledTimes(1);
    const output=Math.ceil(content.length/3);
    expect(result.usage.completion_tokens).toBe(output);
    const units=modelCost(result.routed.model,result.usage.prompt_tokens,output);
    expect(result.routed.units).toBe(units);
    expect(router.observed).toBe(units);
});

it('prefers measured output usage over any text-only estimate',async()=>{
  const router=new ServiceRouter({AI:{run:async()=>({...completion,usage:{prompt_tokens:80,completion_tokens:39}})}});
  const result=await router.infer(input,new AbortController().signal);
  expect(result.usage).toEqual({prompt_tokens:80,completion_tokens:39});
  expect(router.observed).toBe(modelCost(result.routed.model,80,39));
});
