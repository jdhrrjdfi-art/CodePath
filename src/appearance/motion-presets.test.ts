import { expect, it } from 'vitest';
import { motionPlan, motionStyle, motionSpeed, motionTiming } from './motion-presets';
import { appearanceSettings } from './settings';

it('reads old/unknown v1 settings without losing independent appearance preferences', () => {
  const value = appearanceSettings({ background: 'orbits', accent: 'sky', motion: false });
  expect(value).toMatchObject({ version: 1, motionStyle: 'smooth', motionSpeed: 'normal', background: 'orbits', accent: 'sky', motion: false });
  for (const motionSpeed of ['slow','normal','fast'] as const) {
    expect(appearanceSettings({motionSpeed}).motionSpeed).toBe(motionSpeed);
  }
  expect(motionStyle('__proto__')).toBe('smooth'); expect(motionSpeed(Infinity)).toBe('normal');
});
it('gives each style distinct finite page, selection and success geometry', () => {
  for (const event of ['page', 'menu', 'select', 'success', 'item'] as const) {
    const plans = ['smooth', 'spring', 'airy'].map(style => motionPlan(event, 'rich', style, 'normal'));
    expect(new Set(plans.map(plan => plan.frames.map(frame=>frame.transform??'none').join('|'))).size).toBe(3);
    expect(plans.every(plan => (plan.options as KeyframeAnimationOptions).iterations === undefined && Number(plan.options.duration) <= 500)).toBe(true);
  }
});
it('applies speed consistently while keeping all durations bounded', () => {
  for (const level of ['minimal', 'standard', 'rich']) for (const style of ['smooth', 'spring', 'airy']) {
    const durations = ['fast', 'normal', 'slow'].map(speed => motionTiming(level, style, speed, true).duration);
    expect(durations[0]).toBeLessThan(durations[1]); expect(durations[1]).toBeLessThan(durations[2]);
    expect(durations[0]).toBeGreaterThanOrEqual(70); expect(durations[2]).toBeLessThanOrEqual(416);
    expect(durations[2]).toBe(Math.round(durations[1] * 1.6));
  }
});
it('minimal and editor surfaces never move or blur for any style and event', () => {
  for (const style of ['smooth', 'spring', 'airy']) for (const event of ['page', 'select', 'success', 'progress', 'menu'] as const) {
    for (const [level, editor] of [['minimal', false], ['rich', true]] as const) {
      const { frames } = motionPlan(event, level, style, 'slow', editor);
      expect(frames.every(frame => frame.transform === undefined && frame.filter === undefined && frame.height === undefined)).toBe(true);
      expect(frames.at(-1)?.opacity).toBe(1);
    }
  }
});
it('never fades reading text or filters its contrast during a surface transition', () => {
  for (const style of ['smooth', 'spring', 'airy']) for (const level of ['minimal', 'standard', 'rich']) for (const event of ['page', 'menu', 'item', 'select', 'success', 'result'] as const) {
    expect(motionPlan(event, level, style, 'normal').frames.every(frame => (frame.opacity === undefined || frame.opacity === 1) && frame.filter === undefined)).toBe(true);
  }
});

it('keeps route geometry small and removes animated shadows from every surface event',()=>{
 for(const style of ['smooth','spring','airy'])for(const level of ['minimal','standard','rich']){
  for(const event of ['page','success','result','item','select','progress'] as const){
   const plan=motionPlan(event,level,style,'slow');
   expect(plan.frames.every(frame=>frame.boxShadow===undefined&&frame.filter===undefined)).toBe(true);
   if(event==='page')expect(plan.frames.every(frame=>!String(frame.transform??'').includes('scale'))).toBe(true);
  }
 }
});
