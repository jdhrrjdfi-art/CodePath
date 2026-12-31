import { expect, it } from 'vitest';
import { deposit, depth, settle } from './snowdrift';
const sum=(a:Float64Array)=>a.reduce((x,y)=>x+y,0);
it('starts empty, ignores misses and retains every hit, even at the ends',()=>{
  const snow=new Float64Array(120);
  deposit(snow,-1,8); deposit(snow,120,8);
  expect(sum(snow)).toBe(0);
  for(const x of [0,62,119,62,62]){
    const before=sum(snow);
    deposit(snow,x,5);
    expect(sum(snow)-before).toBeCloseTo(Math.PI*25*.32,8);
    expect(snow[x]).toBeGreaterThan(0);
  }
});
it('conserves snow on both slopes and after clearing a track',()=>{
  const snow=new Float64Array(211),flux=snow.slice();
  for(let i=0;i<9;i++)deposit(snow,105,9);
  for(const swipe of [false,true]){
    if(swipe) snow.fill(0,99,112);
    const initial=sum(snow);
    for(let i=0;i<900;i++)settle(snow,flux,Math.max(0,1-i/16));
    expect(sum(snow)).toBeCloseTo(initial,8);
    expect(Math.min(...snow)).toBeGreaterThanOrEqual(0);
    expect(snow[99]).toBeCloseTo(snow[111],6);
    expect(snow[99]).toBeGreaterThan(0);
    const heights=snow.map(depth);
    expect(Math.max(...heights)).toBeLessThan(18);
    expect(Math.max(...heights.slice(1).map((h,i)=>Math.abs(h-heights[i])))).toBeLessThan(.5);
  }
});
