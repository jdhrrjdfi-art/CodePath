import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ viewport:{width:360,height:780}, hasTouch:true, isMobile:true });

test('glass controls persist and the switch tracks a drag and cancels cleanly', async ({page},info)=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const toggle = page.getByRole('switch',{name:'Линза вкладок'});
  const nav = page.locator('.mobile-nav');
  const lens = nav.locator('.mobile-nav-indicator');
  const root = page.locator('html');
  await toggle.scrollIntoViewIfNeeded();
  const glass = page.locator('.glass-settings');
  await glass.locator('summary').click();
  await page.waitForTimeout(550);
  await glass.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.screenshot({path:info.outputPath('glass.png')});
  const quality=async (name:string)=>{
    await glass.getByRole('combobox',{name:'Качество эффектов'}).click();
    await page.getByRole('option',{name,exact:true}).click();
  };
  await quality('Высокое');
  await expect(lens).toHaveCSS('backdrop-filter',/cp-glass-tab/);
  const knob = toggle.locator('span');
  await toggle.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
  const r=(await toggle.boundingBox())!;
  await page.mouse.move(r.x+r.width-8,r.y+14);
  await page.mouse.down();
  await expect(toggle).toHaveAttribute('data-held','');
  await page.mouse.move(r.x+8,r.y+14,{steps:6});
  await expect(knob).toHaveCSS('scale',/1.42/);
  await page.mouse.up();
  await expect(toggle).not.toBeChecked();
  await expect(lens).toHaveCSS('backdrop-filter','none');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await toggle.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true})));
  await expect(toggle).toBeChecked();
  const bend = glass.getByRole('slider',{name:'Преломление'});
  await bend.fill('45');
  await expect(root).toHaveAttribute('data-bend',String(45/70));
  await quality('Низкое');
  await expect(lens).not.toHaveCSS('backdrop-filter',/cp-glass-tab/);
  await page.reload();
  await expect(root).toHaveAttribute('data-glass','low');
  await glass.locator('summary').tap();
  await expect(bend).toHaveValue('45');
  await quality('Высокое');
  await glass.getByRole('button',{name:'Сбросить Преломление'}).tap();
  await expect(bend).toHaveValue('70');
  await glass.getByRole('switch',{name:'Liquid Glass',exact:true}).tap();
  await expect(root).toHaveAttribute('data-glass','off');
  await expect(lens).toHaveCSS('backdrop-filter','none');
  await page.setViewportSize({width:320,height:710});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('each motion style gives the tab lens a different pose and lands on the selected link', async ({page},info)=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const nav=page.locator('.mobile-nav');
  const lens=nav.locator('.mobile-nav-indicator');
  const poses=[];
  for(const style of ['smooth','spring','airy']){
    await page.locator('.motion-style-option[data-style="'+style+'"]').tap();
    await page.locator('.motion-settings').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    if(style==='spring')await page.screenshot({path:info.outputPath('motion.png')});
    await nav.getByRole('link').first().tap();
    await expect(nav).toHaveAttribute('data-active-index','0');
    await page.waitForTimeout(520);
    await nav.getByRole('link').last().tap();
    const sample = await lens.evaluate(async el=>{
      const a=el.getAnimations().find(a=>a.id==='codepath-dock-travel')!;
      const t=Number(a.effect!.getTiming().duration);
      a.pause();a.currentTime=t*.36;
      const transform = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      a.play();await a.finished;
      return [transform.a.toFixed(3),transform.d.toFixed(3),t];
    });
    expect(Number(sample[2])).toBeLessThanOrEqual(230);
    poses.push(sample);
    const box=(await lens.boundingBox())!, target=(await nav.getByRole('link').last().boundingBox())!;
    expect(Math.abs(box.x+box.width/2-target.x-target.width/2)).toBeLessThan(2);
    await page.goto('/index.html#/settings');
  }
  expect(new Set(poses.map(([x,y])=>x+','+y)).size).toBe(3);
  console.log('Dock samples',poses);
});

test('short tap slides without magnifying, hold lifts a clear lens and cancel leaves the value intact', async ({page})=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const toggle = page.getByRole('switch',{name:'Линза вкладок'});
  await toggle.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.waitForTimeout(550);
  const thumb = toggle.locator('span');
  await toggle.tap();
  await expect(toggle).not.toBeChecked();
  const frames=await thumb.evaluate(async el=>{
    const scales=[];
    for(let i=0;i<12;i++){
      await new Promise(requestAnimationFrame);
      const s=getComputedStyle(el);
      scales.push([new DOMMatrixReadOnly(s.transform).a,s.scale,s.backgroundColor]);
    }
    return scales;
  });
  for(const [x,scale,color] of frames) {
    expect(x).toBe(1);
    expect(['none','1']).toContain(scale);
    expect(color).toBe('rgb(255, 255, 255)');
  }
  const r=(await toggle.boundingBox())!;
  await page.mouse.move(r.x+12,r.y+14);
  await page.mouse.down();
  await expect(toggle).not.toHaveAttribute('data-held','');
  await expect(thumb).toHaveCSS('scale',/1.42/);
  await expect(thumb).toHaveCSS('backdrop-filter',/cp-glass-thumb/);
  await toggle.dispatchEvent('pointercancel',{pointerId:1});
  await expect(toggle).not.toHaveAttribute('data-held','');
  await expect(toggle).not.toBeChecked();
  await page.mouse.up();
});

test('glass sliders change the rendered card with a static striped backdrop',async({page},info)=>{
  await seedSyntheticProfile(page,{theme:'dark'});
  const glass=page.locator('.glass-settings');
  await glass.locator('summary').tap();
  await page.addStyleTag({content:'.app-backdrop {background:repeating-linear-gradient(60deg,#091225 0 6px,#4f92ad 6px 13px)!important}.app-backdrop>*{visibility:hidden!important} .glass-settings,.glass-settings *{transition:none!important;animation:none!important}'});
  await glass.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.waitForTimeout(500);
  const box=(await glass.boundingBox())!;
  // No text or controls in this strip. Only the optical effect can change it.
  const clip={x:Math.ceil(box.x),y:Math.ceil(box.y)+36,width:14,height:Math.floor(box.height)-72};
  const image=async()=>{await page.waitForTimeout(250);return (await page.screenshot({clip})).toString('base64')};
  const baseline=await image();
  const changed=async(a:string,b:string)=>page.evaluate(async([first,second])=>{
    async function pixels(png:string){
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d')!;ctx.drawImage(img,0,0);
      return ctx.getImageData(0,0,img.width,img.height).data;
    }
    const left=await pixels(first),right=await pixels(second);
    return left.reduce((n,c,i)=>n+Number(Math.abs(c-right[i])>5),0)/left.length;
  },[a,b]);
  expect(await changed(baseline,await image())).toBeLessThan(.005);
  for(const [key,value,reset] of [['refraction','0','70'],['frost','85','10'],['blur','100','0'],['edge','100','30']]){
    const slider=glass.locator('#glass-'+key);
    await slider.fill(value);
    const difference=await changed(baseline,await image());
    console.log(key,difference);
    expect(difference,key).toBeGreaterThan(.015);
    await slider.fill(reset);
  }
  for(const name of ['Матовый','Кристалл','Прозрачный']){
    await glass.getByRole('combobox',{name:'Стиль'}).click();
    await page.getByRole('option',{name,exact:true}).click();
    const difference=await changed(baseline,await image());
    if(name==='Прозрачный')expect(difference).toBeLessThan(.005);
    else expect(difference,name).toBeGreaterThan(.015);
  }
  await page.screenshot({path:info.outputPath('optics.png')});
});

test('translated interface has clean labels and glass cards across mobile routes',async({page})=>{
  await seedSyntheticProfile(page,{theme:'dark',interfaceLanguage:'en'});
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  for(const [route,selector] of [['settings','.settings-section'],['','.interest-home-card'],['learn','.path-personal-program'],['learn/courses/web-workshop','.course-header-card'],['playground','.playground-choice'],['progress','.statistics-intro']]){
    await page.goto('/#/'+route);
    await expect(page.locator(selector).first()).toBeVisible();
    const issues=await page.evaluate(selector=>{
      const missing=Array.from(document.querySelectorAll(selector)).filter(el=>{
        // Open groups expose the wallpaper between their individual controls.
        if(el.matches('.settings-section.open-options')) {
          const controls=el.querySelectorAll('button.toggle,.icon-button,.glass-slider,.button,.theme-option,.background-option,.interface-font-card,.choice-card,.setting-row');
          return getComputedStyle(el).backdropFilter!=='none' || !Array.from(controls).some(c=>
            [getComputedStyle(c),getComputedStyle(c,'::before'),getComputedStyle(c,'::after')].some(s=>s.backdropFilter!=='none'));
        }
        return !getComputedStyle(el).backdropFilter.includes('cp-glass');
      }).map(el=>el.className);
      const labels=Array.from(document.querySelectorAll<HTMLElement>('main *, .mobile-nav *, .topbar *'))
        .filter(el=>el.offsetWidth&&el.offsetHeight&&!el.closest('pre,code,textarea,[contenteditable],.monaco-editor'))
        .flatMap(el=>[el.ariaLabel,el.title,...Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent)])
        .filter(value=>value&&/[а-яё—–]|\.$/i.test(value.trim()));
      return {missing,labels};
    },selector);
    expect(issues,route).toEqual({missing:[],labels:[]});
  }
});
