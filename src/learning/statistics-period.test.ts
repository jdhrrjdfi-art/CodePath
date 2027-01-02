import {expect, test} from 'vitest';
import {createProfile} from '../storage/database';
import {learningStatistics} from './statistics';

test('months sort in calendar order and minutes round once per bucket',()=>{
  const profile=createProfile();
  profile.activeLearningSeconds={'2024-12-10':120,'2024-03-10':20,'2024-03-11':20,'2024-11-11':60};
  const stats=learningStatistics(profile,'all',new Date(2024,11,20,12).getTime(),'en');
  expect(stats.timeline.map(item=>item.minutes)).toEqual([1,1,2]);
  expect(stats.minutes).toBe(4);
});

test('a seven-day view omits the eighth day and monthly labels end on a valid day',()=>{
  const profile=createProfile();
  profile.activeLearningSeconds={'2024-03-24':60,'2024-03-25':60,'2024-03-31':5};
  const now=new Date(2024,2,31,10).getTime();
  const week=learningStatistics(profile,'week',now);
  expect(week.seconds).toBe(65);
  expect(week.timeline).toHaveLength(2);
  expect(learningStatistics(profile,'month',now).timeline.at(-1)?.label).toBe('31.3');
  const noActivity=learningStatistics(profile,'week',new Date(2024,4,1).getTime());
  expect(noActivity.hasTime).toBe(false);
  expect(noActivity.timeline).toHaveLength(0);
});
