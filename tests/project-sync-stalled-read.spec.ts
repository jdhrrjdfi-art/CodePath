import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { portableState } from '../src/accounts/portable-state.js';

test.use({serviceWorkers:'block'});
for(const delayed of ['read','write'] as const) {
  test('project sync recovers without duplicate writes after a stalled '+delayed,async({page,context,baseURL})=>{
    test.setTimeout(60000);
    const origin=new URL(baseURL!).origin;
    const initial={id:'project-a',name:'Sync fixture',language:'javascript',entry:'main.js',files:{'main.js':'// original'},folders:[],stdin:''};
    let library={version:1,revision:0,projects:[initial]},revision=1,writes=0,reads=0;
    let stall=false,held=false,release!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const profile=await seedSyntheticProfile(page);
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/api/accounts/config')return route.fulfill({json:{configured:true,emailConfigured:true}});
      if(url.pathname==='/api/accounts/me')return route.fulfill({json:{user:{id:'student',username:'student',admin:false},csrf:'fixture'}});
      if(url.pathname==='/api/accounts/progress')return route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:portableState(profile),stateRevision:1}});
      if(url.pathname==='/api/accounts/projects'){
        const req=route.request().postDataJSON();
        if(req.action==='write'){
          expect(req.baseRevision).toBe(revision);
          library=req.library;revision++;writes++;
        }else{reads++;}
        const snapshot={library,revision,history:[]};
        if(req.action===delayed&&stall&&!held){
          held=true;
          await gate;
          return route.fulfill({json:snapshot}).catch(()=>{});
        }
        return route.fulfill({json:snapshot});
      }
      if(url.pathname.startsWith('/api/'))return route.fulfill({json:{}});
      return route.continue();
    });
    try{
      await page.goto('/#/playground/projects');await page.reload();
      await expect(page.getByRole('button',{name:'Sync fixture',exact:true})).toBeVisible();
      const saved=page.getByText('Проекты сохранены на сервере',{exact:true});
      await expect(saved).toBeVisible();
      const previousWrites=writes;
      stall=true;
      if(delayed==='read'){
        await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
        await expect.poll(()=>held).toBe(true);
      }
      const editor=page.getByRole('textbox',{name:'Редактор javascript',exact:true});
      await editor.focus();await editor.press('ControlOrMeta+A');await page.keyboard.insertText('// saved after stall');
      await expect(page.getByText('Все изменения сохранены',{exact:true})).toBeVisible();
      await expect.poll(()=>held).toBe(true);
      const readsAtStall=reads;
      expect(library.projects[0].files['main.js']).toBe(delayed==='write'?'// saved after stall':'// original');
      await page.evaluate(()=>window.dispatchEvent(new Event('online')));
      await expect(saved).toBeVisible();
      await expect.poll(()=>reads,{timeout:21000}).toBeGreaterThan(readsAtStall);
      await expect.poll(()=>library.projects[0].files['main.js']).toBe('// saved after stall');
      await expect(saved).toBeVisible();
      release();
      expect(writes).toBe(previousWrites+1);
      expect(library.projects).toHaveLength(1);
    }finally{release();}
  });
}
