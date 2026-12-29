import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({viewport:{width:360,height:780},isMobile:true,hasTouch:true});

test('reuse the mobile reveal in both directions and persist the last choice',async({page})=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const button=page.locator('.topbar [data-palette-control]');
  await button.scrollIntoViewIfNeeded();
  await page.evaluate(()=>{
    const start=document.startViewTransition.bind(document);
    document.startViewTransition=(...args)=>{
      const root=document.documentElement;
      root.dataset.captures=String(Number(root.dataset.captures||0)+1);
      const transition=start(...args);
      void transition.ready.then(()=>{
        const animation=document.getAnimations().find(a=>a instanceof CSSAnimation && a.animationName==='mobile-palette-reveal')!;
        const sample=()=>{
          if(!animation||animation.playState!=='running')return;
          if(animation.playbackRate<0)root.dataset.reversed='yes';
          if(Number(animation.currentTime)>60)root.dataset.started='yes';
          requestAnimationFrame(sample);
        };
        sample();
      },()=>{root.dataset.skipped='yes'});
      return transition;
    };
  });
  const box=(await button.boundingBox())!;
  const tap=()=>page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  const root=page.locator('html');
  await tap();
  await page.waitForFunction(()=>document.documentElement.dataset.started==='yes');
  await tap();
  await expect(root).toHaveAttribute('data-reversed','yes');
  await expect(root).not.toHaveAttribute('data-mobile-reveal','');
  await expect(root).toHaveAttribute('data-theme','dark');
  await expect(root).toHaveAttribute('data-captures','1');
  await expect(root).not.toHaveAttribute('data-skipped','yes');
  for(let i=0;i<5;i++)await tap();
  await expect(root).not.toHaveAttribute('data-mobile-reveal','');
  await expect(root).toHaveAttribute('data-theme','light');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme','light');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(root).toHaveAttribute('data-motion','off');
  await button.tap();
  await expect(root).toHaveAttribute('data-theme','dark');
  await expect(root).not.toHaveAttribute('data-mobile-reveal','');
});

test('all nine speed and style combinations change real switch timing and hold stays centred',async({page})=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const toggle=page.getByRole('switch',{name:'Линза вкладок'});
  const thumb=toggle.locator('span');
  const samples=[];
  for(const style of ['smooth','spring','airy']){
    await page.locator('.motion-style-option[data-style="'+style+'"]').tap();
    const row=[];
    for(const speed of ['Медленно','Обычно','Быстро']){
      await page.locator('.glass-speed').getByRole('button',{name:speed}).tap();
      await toggle.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await toggle.tap();
      const pose=await thumb.evaluate(async(el)=>{
        const a=el.getAnimations().find(a=>a instanceof CSSTransition && a.transitionProperty==='translate')!;
        const t=Number(a.effect!.getTiming().duration);
        a.pause();a.currentTime=t*.5;
        const style=getComputedStyle(el);
        const x=parseFloat(style.translate);
        const progress=el.parentElement!.ariaChecked==='true'?x/18:1-x/18;
        const scale=style.scale;
        a.play();await a.finished;
        return {t,progress:Math.round(progress*100),scale};
      });
      expect(['none','1']).toContain(pose.scale);
      row.push(pose);
    }
    expect(row[0].t).toBeGreaterThan(row[1].t);
    expect(row[1].t).toBeGreaterThan(row[2].t);
    samples.push(row);
  }
  expect(new Set(samples.map(row=>row[1].progress)).size).toBe(3);
  console.log('Measured switch timing',JSON.stringify(samples));
  for(let i=0;i<2;i++){
    const before=(await thumb.boundingBox())!;
    await page.mouse.move(before.x+16,before.y+12);
    await page.mouse.down();
    await expect(thumb).toHaveCSS('scale',/1.42/);
    const lifted=(await thumb.boundingBox())!;
    expect(Math.abs(lifted.x+lifted.width/2-before.x-before.width/2)).toBeLessThan(1);
    await page.mouse.up();
    await expect(thumb).toHaveCSS('scale','none');
    await page.waitForTimeout(300);
  }
});

test('two interest tiles bend only the background and top controls scroll out of the way',async({page},info)=>{
  const profile=await seedSyntheticProfile(page,{theme:'dark'});
  await page.evaluate(async(profile)=>{
    profile.learningPreferences.interests.push({kind:'direction',directionId:'computer-science'});
    await new Promise<void>((resolve,reject)=>{
      const open=indexedDB.open('codepath-ai');
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('profile','readwrite');
        tx.objectStore('profile').put(profile,'local');
        tx.oncomplete=()=>{db.close();resolve()};
        tx.onerror=()=>reject(tx.error);
      };
    });
  },profile);
  await page.goto('/index.html#/');
  await page.reload();
  const cards=page.locator('.interest-home-card');
  await expect(cards).toHaveCount(2);
  await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  await page.waitForTimeout(850);
  for(const card of await cards.all()){
    await expect(card).toHaveCSS('backdrop-filter',/cp-glass-rim/);
    const target=card.locator('.card-progress > .button');
    await expect(target).toHaveCSS('backdrop-filter','none');
    await expect(target).toHaveCSS('box-shadow','none');
  }
  expect(await page.locator('.topbar').evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  const bottom=await cards.last().evaluate(el=>el.getBoundingClientRect().bottom);
  expect(await cards.first().evaluate(el=>el.getBoundingClientRect().bottom)).toBeCloseTo(bottom,0);
  expect(bottom).toBeLessThan(await page.locator('.mobile-nav').evaluate(el=>el.getBoundingClientRect().top));
  await page.screenshot({path:info.outputPath('courses.png')});
});

for (const [theme, lang, width] of [['dark','ru',360],['light','en',320]] as const) {
  test('open home and appearance groups keep their controls ' + theme, async ({page}, info) => {
    await page.setViewportSize({width, height:780});
    await seedSyntheticProfile(page, {theme, interfaceLanguage:lang});
    await page.goto('/#/');
    await expect(page.locator('.interest-home-heading')).toHaveCSS('backdrop-filter','none');
    const rows = page.locator('.home-advice-link');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({has:page.locator('h3')})).toHaveCount(2);
    const background = page.locator('.home-advice-link[href$="custom-background"] p');
    await expect(background).toHaveText(lang==='ru' ? 'Живой поток' : 'Living flow');
    const url = await rows.first().getAttribute('href');
    await expect(page.locator('.home-advice-card[data-kind=course]').first()).toHaveCSS('backdrop-filter',/cp-glass-rim/);
    await expect(page.locator('.interest-home-heading')).toHaveCSS('background-image','none');
    await expect(page.locator('link[rel=icon]')).toHaveAttribute('href',/favicon.svg.*3b/);
    await page.waitForTimeout(850);
    await page.screenshot({path:info.outputPath('home-'+theme+'.png')});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await rows.first().tap();
    await expect(page).toHaveURL(u=>u.hash===url);
    for (const id of ['custom-accent','custom-background','fonts']) {
      const group = page.locator('#settings-'+id);
      await expect(group).toHaveCSS('backdrop-filter', 'none');
      await expect(group).toHaveCSS('background-image','none');
      const option = group.locator('.theme-option,.background-option,.interface-font-card').first();
      await expect(option).toHaveCSS('backdrop-filter',/cp-glass-/);
      await group.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      await page.waitForTimeout(420);
      await page.screenshot({path:info.outputPath(id+'-'+theme+'.png')});
    }
    await expect(page.locator('.glass-settings')).toHaveCSS('backdrop-filter',/cp-glass-/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });
}
