import { getCourse, getLesson } from '../content/catalog';
import type { Profile } from '../domain/types';

export type StatisticsPeriod = 'week' | 'month' | 'year' | 'all';
type Event = { at: number; day: string; type: 'lesson' | 'attempt'; key: string; language: string; topic: string; passed?: boolean; code?: boolean; kind?: string };
const validTime = (value: unknown) => { const time = typeof value === 'string' ? Date.parse(value) : NaN; return Number.isFinite(time) && time <= Date.now() + 86400000 ? time : null; };
const dayKey = (time: number) => { const date = new Date(time); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; };
function startOf(period:StatisticsPeriod, now:number) {
  if(period==='all')return 0;
  const first=new Date(now);
  first.setHours(0,0,0,0);
  first.setDate(first.getDate()-(period==='week'?6:period==='month'?29:364));
  return first.getTime();
}

export function learningStatistics(profile: Profile, period: StatisticsPeriod, now = Date.now(), locale: 'ru' | 'en' = 'ru') {
  const events: Event[] = [];
  const add = (date: unknown, event: Omit<Event,'at'|'day'>) => { const at = validTime(date); if (at !== null) events.push({...event,at,day:dayKey(at)}); };
  for (const [id, at] of Object.entries(profile.completed)) {
    const lesson = getLesson(id), course = lesson && getCourse(lesson.courseId);
    add(at,{type:'lesson',key:id,language:course?.languageIds[0] ?? 'other',topic:lesson?.topic ?? lesson?.title ?? id});
  }
  for (const attempt of profile.attempts) {
    const lesson = getLesson(attempt.lessonId), course = attempt.courseId ? getCourse(attempt.courseId) : lesson && getCourse(lesson.courseId);
    add(attempt.at,{type:'attempt',key:`${attempt.lessonId}:${attempt.exerciseId ?? 'main'}`,language:course?.languageIds[0] ?? 'other',topic:lesson?.topic ?? lesson?.title ?? attempt.lessonId,passed:attempt.passed,code:true,kind:'code'});
  }
  for (const program of Object.values(profile.dynamicLearning?.programs ?? {})) {
    const subject = program.request.subject;
    const language = subject.kind === 'language'
      ? subject.key.startsWith('custom') ? subject.title : subject.key.replace(/^language:/,'')
      : 'other';
    for (const [nodeId, progress] of Object.entries(program.progress)) {
      const topic = program.accepted?.curriculum.nodes.find(node=>node.id===nodeId)?.title ?? nodeId;
      if (progress.activities?.completedAt) add(progress.activities.completedAt,{type:'lesson',key:`${program.id}:${nodeId}`,language,topic});
      const entries = progress.activities?.entries;
      if (entries) for (const [activityId, entry] of Object.entries(entries)) for (const attempt of entry.attempts) {
        const material = profile.dynamicLearning?.materials[program.materials[nodeId]];
        const kind = material?.content.activitySet?.items.find(item=>item.id===activityId)?.kind ?? 'unknown';
        add(attempt.at,{type:'attempt',key:`${program.id}:${nodeId}:${activityId}`,language,topic,passed:attempt.passed,code:typeof attempt.code==='string'&&attempt.code.trim().length>0,kind});
      }
      // Restored or merged topics may have both standalone code checks and activity answers.
      for (const attempt of progress.attempts) add(attempt.at,{type:'attempt',key:`${program.id}:${nodeId}:legacy`,language,topic,passed:attempt.check.passed,code:attempt.code.trim().length>0,kind:'code'});
    }
  }
  const allDays = [...new Set(events.map(event=>event.day))].sort();
  let longest = 0, current = 0, previous = '';
  for (const day of allDays) { const next = previous ? dayKey(new Date(`${previous}T12:00:00`).getTime()+86400000) : ''; current = day === next ? current+1 : 1; longest = Math.max(longest,current); previous = day; }
  const today = dayKey(now), yesterday = dayKey(now-86400000);
  const currentStreak = previous === today || previous === yesterday ? current : 0;
  const from = startOf(period,now), selected = events.filter(event=>event.at>=from&&event.at<=now);
  const attempts = selected.filter(event=>event.type==='attempt');
  const lessons = selected.filter(event=>event.type==='lesson');
  const solved = new Set(attempts.filter(event=>event.passed).map(event=>event.key));
  const programs = new Set(attempts.filter(event=>event.code).map(event=>event.key));
  let seconds = 0;
  const grouped = new Map<string,{title:string;attempts:number;passed:number}>();
  const languages = new Map<string,number>();
  for (const event of selected) {
    languages.set(event.language,(languages.get(event.language)??0)+1);
    if(event.type==='attempt') { const entry=grouped.get(event.topic)??{title:event.topic,attempts:0,passed:0};entry.attempts++;if(event.passed)entry.passed++;grouped.set(event.topic,entry); }
  }
  const topics=[...grouped.values()].map(topic=>({...topic,percent:Math.round(topic.passed/topic.attempts*100)})).sort((a,b)=>b.attempts-a.attempts);
  const timeline = new Map<string,{label:string;seconds:number;tasks:number;passed:number;attempts:number}>();
  const labels = new Intl.DateTimeFormat(locale, period==='week' ? {weekday:'short'} : {month:'short',year:period==='all'?'2-digit':undefined});
  function bucket(at:number) {
    const date = new Date(at);
    const day = dayKey(at);
    const first = Math.floor((date.getDate()-1)/5)*5+1;
    const month = day.slice(0,7);
    const key = period==='week' ? day : period==='month' ? month+'-'+String(first).padStart(2,'0') : month;
    const existing = timeline.get(key);
    if (existing) return existing;
    const last = Math.min(first+4,new Date(date.getFullYear(),date.getMonth()+1,0).getDate());
    const label = period==='month' ? (first===last ? String(first) : first+'–'+last)+'.'+(date.getMonth()+1) : labels.format(date);
    const item = {label,seconds:0,tasks:0,passed:0,attempts:0};
    timeline.set(key,item);
    return item;
  }
  for(const event of attempts) {
    const item = bucket(event.at);
    item.tasks++;
    item.attempts++;
    if(event.passed)item.passed++;
  }
  for(const [day,value] of Object.entries(profile.activeLearningSeconds ?? {})){
    const at=Date.parse(day+'T12:00:00');
    if(!Number.isFinite(at)||at<from||at>now+43200000||!Number.isFinite(value)||value<=0)continue;
    seconds+=value;
    bucket(at).seconds+=value;
  }
  const series=[...timeline.entries()].sort(([a],[b])=>a.localeCompare(b))
    .map(([,item])=>({...item,minutes:Math.round(item.seconds/60)}));
  return {seconds,minutes:Math.round(seconds/60),hasTime:seconds>0,lessons:new Set(lessons.map(event=>event.key)).size,tasks:solved.size,attempts:attempts.length,accuracy:attempts.length?Math.round(attempts.filter(event=>event.passed).length/attempts.length*100):null,programs:programs.size,currentStreak,longestStreak:longest,languages:[...languages].filter(([name])=>name!=='other').sort((a,b)=>b[1]-a[1]),topics,strong:topics.filter(topic=>topic.attempts>=2&&topic.percent>=75).sort((a,b)=>b.percent-a.percent),weak:topics.filter(topic=>topic.attempts>=2&&topic.percent<60).sort((a,b)=>a.percent-b.percent),timeline:series,errors:attempts.filter(event=>!event.passed).reduce<Record<string,number>>((acc,event)=>{const key=event.kind??'unknown';acc[key]=(acc[key]??0)+1;return acc;},{}),hasGrades:false};
}
