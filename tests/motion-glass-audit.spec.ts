import { expect, test } from '@playwright/test';
import { glassSurfaces } from '../src/appearance/motion';
import { seedSyntheticProfile } from './controls-helpers';

// Also look for new card classes outside the shared registry. Exercise the
// actual event listeners without activating links, saving settings or sending forms.
const routes = [
  ['', '.interest-home-card'],
  ['learn', '.path-personal-program'],
  ['learn/courses/web-workshop', '.course-header-card'],
  ['playground', '.playground-choice'],
  ['progress', '.statistics-intro,.statistics-card'],
  ['settings', '.settings-section'],
];

for(const mobile of [true,false]) for(const theme of ['light','dark'] as const) {
  test('motion and glass across '+(mobile?'Android':'desktop')+' screens in '+theme,async({browser},info)=>{
    const page=await browser.newPage({reducedMotion:'no-preference',...(mobile ? {
      userAgent:'CodePathAndroidApp/1',viewport:{width:375,height:800},isMobile:true,hasTouch:true,
    } : {viewport:{width:1440,height:900}})});
    try {
      await seedSyntheticProfile(page,{theme});
      const issues:string[]=[];
      const report=[];
      for(const [route,anchor] of routes){
        await page.goto('/#/'+route);
        await expect(page.locator(anchor).first()).toBeVisible({timeout:5000});
        await expect(page.locator('html')).toHaveAttribute('data-motion','on');
        const rows=await page.evaluate(async selector=>{
          const candidates = Array.from(document.querySelectorAll<HTMLElement>(
            selector+', main [class*="-card"], main [class*="-tile"]'));
          const rows=[];
          for(const tile of candidates){
            if(!tile.getClientRects().length || tile.closest('[inert], [aria-disabled=true], :disabled, [data-motion-ignore],.monaco-editor')
              || tile.querySelector('iframe,.monaco-editor,.monaco-container'))continue;
            if(!tile.matches(selector) && !Array.from(tile.classList).some(c=>/-(card|tile)$/.test(c)))continue;
            const label=tile.tagName+'.'+Array.from(tile.classList).join('.');
            const style=getComputedStyle(tile);
            const material=style.backdropFilter!=='none' && (style.boxShadow!=='none'||parseFloat(style.borderTopWidth)>0);
            const box=tile.getBoundingClientRect();
            const press=(type:string)=>tile.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,
              pointerId:81,isPrimary:true,pointerType:'touch',clientX:box.x+box.width/2,clientY:box.y+box.height/2}));
            press('pointerdown');
            const animated=(id:string)=>tile.getAnimations().some(a=>a.id===id && Number(a.effect?.getComputedTiming().duration)>0);
            const held=tile.hasAttribute('data-glass-held');
            const motion=animated('codepath-press');
            press('pointercancel');
            const released=!tile.hasAttribute('data-glass-held') && animated('codepath-release');
            rows.push({label,material,held,motion,released});
            if(rows.length%8===0)await new Promise(requestAnimationFrame);
          }
          return rows;
        },glassSurfaces);
        expect(rows.length,route).toBeGreaterThan(0);
        report.push({route,rows});
        for (const row of rows) {
          const missing=Object.entries(row).filter(([,v])=>v===false).map(([k])=>k);
          if(missing.length)issues.push('/'+route+' '+row.label+' '+missing.join(','));
        }
      }
      await info.attach('motion-glass-'+theme+'.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
      console.log(theme,report.map(r=>[r.route||'home',r.rows.length]));
      expect([...new Set(issues)]).toEqual([]);
    } finally {await page.close();}
  });
}
