import {expect,it} from 'vitest';
import {mergePortableStates,portableState} from './portable-state.js';
import {createProfile} from '../storage/database';

const keys=['exploredFeatures','dismissedSuggestions'] as const;
it.each(keys)('keeps both offline devices\' new entries in %s after reconnect',key=>{
  const base=portableState(createProfile());
  base.settings[key]=['appearance-settings'];
  const phone=structuredClone(base),desk=structuredClone(base);
  phone.settings[key]!.push('custom-background');
  desk.settings[key]!.push('custom-accent');
  for(const [local,cloud] of [[phone,desk],[desk,phone]]){
    const merged=mergePortableStates(base,local,cloud);
    expect([...merged.state.settings[key]!].sort()).toEqual(['appearance-settings','custom-accent','custom-background']);
    expect(merged.conflicts).toEqual([]);
  }
});
it.each(keys)('retains additions to a full %s list without reintroducing evicted history',key=>{
  const base=portableState(createProfile());
  base.settings[key]=Array.from({length:64},(_,i)=>'feature-'+i);
  const phone=structuredClone(base),desk=structuredClone(base);
  phone.settings[key]=[...base.settings[key]!.slice(1),'custom-background'];
  desk.settings[key]=[...base.settings[key]!.slice(1),'custom-accent'];
  const merged=mergePortableStates(base,phone,desk);
  const items=portableState(merged.state).settings[key]!;
  expect(items).toHaveLength(64);
  expect(items).toContain('custom-accent');
  expect(items).toContain('custom-background');
  expect(items).not.toContain('feature-0');
  expect(items).not.toContain('feature-1');
});
