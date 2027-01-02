import {expect,it} from 'vitest';
import {activePaints,settleCoveredWaves,type PalettePaint,type PaletteWaves} from './palette-waves';
import {paletteRadius} from './background-renderer';
const dark:PalettePaint={key:'dark:sky',options:{theme:'dark',accent:'#92cfff',preset:'aurora',motion:true,level:'rich'}};
const light:PalettePaint={key:'light:sky',options:{...dark.options,theme:'light',accent:'#1c5f8a'}};
it('retains both independently moving fronts while reusing the same two palettes',()=>{
 const model:PaletteWaves={base:dark,waves:[]};
 for(let index=0;index<24;index++)model.waves.push({paint:index%2?dark:light,x:index%2?200:400,y:300,radius:1000,start:index*20,duration:1200});
 expect(activePaints(model)).toHaveLength(2);expect(model.waves).toHaveLength(24);
 const original=paletteRadius(model.waves[0],100);expect(original).toBeGreaterThan(200);
 expect(paletteRadius(model.waves[0],200)).toBeGreaterThan(original);expect(paletteRadius(model.waves[1],200)).toBeLessThan(paletteRadius(model.waves[0],200));
 expect(settleCoveredWaves(model,1199)).toBe(false);expect(model.waves).toHaveLength(24);
 expect(settleCoveredWaves(model,1200)).toBe(true);expect(model.base).toBe(light);expect(model.waves).toHaveLength(23);expect(model.waves[0].start).toBe(20);
 expect(settleCoveredWaves(model,1660)).toBe(true);expect(model.base).toBe(dark);expect(model.waves).toHaveLength(0);
});
