import type {BackgroundOptions,PaletteCircle} from './background-renderer';
export interface PalettePaint {key:string;options:BackgroundOptions}
export interface PaletteWave extends PaletteCircle {paint:PalettePaint}
export interface PaletteWaves {base:PalettePaint;waves:PaletteWave[]}
export function activePaints(model:PaletteWaves){return [...new Map([model.base,...model.waves.map(wave=>wave.paint)].map(paint=>[paint.key,paint])).values()];}
export function settleCoveredWaves(model:PaletteWaves,now:number){
  let covered=-1;model.waves.forEach((wave,index)=>{if(now>=wave.start+wave.duration)covered=index;});
  if(covered<0)return false;model.base=model.waves[covered].paint;model.waves.splice(0,covered+1);return true;
}
