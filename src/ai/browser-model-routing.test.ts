import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../storage/database',()=>({loadProfile:async()=>({aiSetup:{mode:'local',browserModel:'Qwen3-0.6B-q4f32_1-MLC'}})}));
vi.mock('./browser-model',()=>({browserModels:[{id:'Qwen3-0.6B-q4f32_1-MLC'}],localModelStatus:()=>({ready:true,loading:false,error:''}),loadBrowserModel:vi.fn(),askBrowserModel:vi.fn(async()=>({source:'external-model',providerKind:'local',text:'ok',recommendations:[]}))}));
afterEach(()=>vi.unstubAllGlobals());
it('routes local mentor requests locally and never sends unsupported work to the server',async()=>{
 vi.stubGlobal('window',{location:{hostname:'cpdth.pages.dev'}});const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
 const {tutorApi}=await import('./client');const status=await tutorApi.status();expect(status.session).toBe('browser-local');expect(status.providerKind).toBe('local');
 expect((await tutorApi.ask({question:'test'},status.session!,new AbortController().signal)).text).toBe('ok');
 await expect(tutorApi.generateVariant({},status.session!,new AbortController().signal)).rejects.toThrow(/Локальная модель/);
 expect(fetch).not.toHaveBeenCalled();
});
