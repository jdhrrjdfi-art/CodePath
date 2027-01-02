import {test,expect} from '@playwright/test';
import {appearanceSettings} from '../src/appearance/settings';
import {seedSyntheticProfile} from './controls-helpers';
import {portableState, type PortableState} from '../src/accounts/portable-state.js';

test('profile colour survives palette edits, theme changes, sign-out, legacy sync and account switches',async({page})=>{
  test.setTimeout(85000);
  const progress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};
  const initial=(hex?:string):PortableState=>({
    settings:{theme:'dark',fontSize:16,wordWrap:true,interfaceLanguage:'ru',
      appearance:appearanceSettings({accent:'indigo',customAccent:hex})},
    learningPreferences:{version:1,interests:[],dailyGoal:null,onboarding:{status:'skipped',at:'2026-12-01T00:00:00Z'}},
  });
  const cloud:Record<string,PortableState>={first:initial('#146d43'),second:initial()};
  let account:string|null=null;
  await page.addInitScript(()=>{
    const samples:string[]=[];
    // Registered colour properties serialize as rgb() after CSS loads.
    const parser=document.createElement('canvas').getContext('2d')!;
    Object.assign(window,{paletteSamples:samples});
    const sample=()=>{
      const root=document.documentElement;
      const colour=root && getComputedStyle(root).getPropertyValue('--accent-original').trim();
      if(colour && CSS.supports('color',colour)){
        parser.fillStyle=colour;
        if(samples.at(-1)!==parser.fillStyle)samples.push(parser.fillStyle);
      }
      if(performance.now()<3000)requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.route('https://accounts.google.com/**',r=>r.abort());
  await page.route('**/api/accounts/**',route=>{
    const endpoint=new URL(route.request().url()).pathname;
    if(endpoint.endsWith('/config'))return route.fulfill({json:{configured:true,emailConfigured:true}});
    if(endpoint.endsWith('/me'))return route.fulfill({json:{
      user:account?{id:account,username:account,admin:false,provider:'email'}:null,
      csrf:account?'synthetic-csrf':null,
    }});
    if(endpoint.endsWith('/progress')&&account){
      const body=route.request().postDataJSON();
      if(body.action==='merge'&&body.state)cloud[account]=portableState(body.state);
      return route.fulfill({json:{progress,state:cloud[account],stateRevision:1}});
    }
    if(endpoint.endsWith('/logout'))account=null;
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    const {appearanceSettings}=await import('/src/appearance/settings.ts');
    profile.settings.appearance=appearanceSettings({accent:'indigo',customAccent:'#813fab'});
    await saveProfile(profile);
  });
  const root=page.locator('html');
  await page.reload();
  await expect(root).toHaveAttribute('data-custom-accent','#813fab');
  const login=async(id:string,hex:string)=>{
    account=id;
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(root).toHaveAttribute('data-custom-accent',hex);
    await expect.poll(()=>root.evaluate(el=>el.style.getPropertyValue('--accent-original'))).toBe(hex || '#bec7ff');
    await page.goto('/#/settings');
    await expect(page.locator('.topbar .profile-identity')).toBeVisible();
  };
  const logout=async()=>{
    await page.locator('.topbar .profile-identity').click();
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
    await expect(root).toHaveAttribute('data-custom-accent','#813fab');
    await expect(root).toHaveCSS('--startup-accent-original','#813fab');
  };
  await login('first','#146d43');
  await expect(root).toHaveCSS('--startup-accent-original','#146d43');
  await page.locator('.custom-theme-option').click();
  await page.locator('.color-brightness').click({position:{x:10,y:28}});
  await expect(root).not.toHaveAttribute('data-custom-accent','#146d43');
  const picked=(await root.getAttribute('data-custom-accent'))!;
  expect(picked).toMatch(/^#[0-9a-f]{6}$/i);
  await page.getByRole('button',{name:'Светлая',exact:true}).click();
  await expect(root).toHaveAttribute('data-theme','light');
  await expect(root).toHaveAttribute('data-custom-accent',picked);
  await expect.poll(()=>cloud.first.settings.appearance?.customAccent).toBe(picked);
  await page.reload();
  await expect(root).toHaveAttribute('data-custom-accent',picked);
  await expect(root).toHaveCSS('--startup-accent-original',picked);
  const samples=await page.evaluate(()=>(window as Window & {paletteSamples?:string[]}).paletteSamples);
  expect(samples).toEqual([picked]);
  await logout();
  await login('second','');
  await logout();
  delete cloud.first.settings.appearance!.customAccent;
  await login('first',picked);
  await expect.poll(()=>cloud.first.settings.appearance?.customAccent).toBe(picked);
  expect(cloud.second.settings.appearance?.customAccent).toBeUndefined();
});
