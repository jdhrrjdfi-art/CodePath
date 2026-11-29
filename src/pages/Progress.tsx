import { useMemo, useRef, useState } from 'react';
import { BarChart3, BookOpen, CheckCheck, Clock3, CodeXml, Flame, Gauge, GraduationCap, Target, TrendingUp } from 'lucide-react';
import { useLearning } from '../state/learning-context';
import { useAccounts } from '../accounts/account-context';
import { languages } from '../content/catalog';
import { learningStatistics, type StatisticsPeriod } from '../learning/statistics';
import { useSurfaceMotion } from '../appearance/motion';

const periods: {id:StatisticsPeriod;label:string}[] = [{id:'week',label:'Неделя'},{id:'month',label:'Месяц'},{id:'year',label:'Год'},{id:'all',label:'Всё время'}];
const kindLabel:Record<string,string> = {'single-choice':'Один ответ','multiple-choice':'Несколько ответов','find-error':'Анализ кода','repair-code':'Исправление кода','write-code':'Свой код','remove-line':'Поиск лишней строки',code:'Проверка кода',unknown:'Другие задания'};

export function Progress({knowledge=false}:{knowledge?:boolean}) {
  const {profile}=useLearning();
  const isPro=useAccounts().user?.tier==='pro';
  const [period,setPeriod]=useState<StatisticsPeriod>('week');
  const [metric,setMetric]=useState<'tasks'|'minutes'>('tasks');
  const chart=useRef<HTMLElement>(null);
  useSurfaceMotion(chart,period+metric,'progress');
  const stats=useMemo(()=>learningStatistics(profile,period),[profile,period]);
  const max=Math.max(1,...stats.timeline.map(item=>metric==='tasks'?item.tasks:item.minutes));
  const points=stats.timeline.map((item,index)=>`${stats.timeline.length===1?50:5+index*90/(stats.timeline.length-1)},${90-(item.attempts?item.passed/item.attempts*80:0)}`).join(' ');
  const cards=[
    {icon:Clock3,label:'Активное обучение',value:stats.hasTime?`${stats.minutes} мин`:'—',hint:stats.hasTime?'Учитываются действия при открытой учебной странице':'Ранее время не измерялось'},
    {icon:BookOpen,label:'Уроков пройдено',value:String(stats.lessons)},
    {icon:CheckCheck,label:'Заданий выполнено',value:String(stats.tasks)},
    {icon:Target,label:'Верных ответов',value:stats.accuracy===null?'—':`${stats.accuracy}%`},
    {icon:GraduationCap,label:'Средняя оценка',value:'—',hint:'Оценки за уроки пока не сохранялись'},
    {icon:CodeXml,label:'Проверенных программ',value:String(stats.programs),hint:'Учитывается код, отправленный на проверку'},
    {icon:Flame,label:'Текущая серия',value:`${stats.currentStreak} дн.`},
    {icon:TrendingUp,label:'Самая длинная серия',value:`${stats.longestStreak} дн.`},
  ];
  return <div className="progress-page statistics-page">
    <header className="statistics-heading"><BarChart3 size={29} aria-hidden="true"/><h1>{knowledge?'Мои знания':'Твоя статистика'}</h1></header>
    <div className="statistics-periods" role="group" aria-label="Период статистики">{periods.map(item=><button key={item.id} type="button" aria-pressed={period===item.id} onClick={()=>setPeriod(item.id)}>{item.label}</button>)}</div>
    <section ref={chart} className="statistics-chart panel" aria-label="Активность обучения"><div className="statistics-chart-head"><div><span>{metric==='tasks'?'Заданий проверено':'Активное время'}</span><strong>{metric==='tasks'?stats.attempts:stats.hasTime?`${stats.minutes} мин`:'—'}</strong></div><div className="statistics-metrics" role="group" aria-label="Показатель графика"><button aria-pressed={metric==='tasks'} onClick={()=>setMetric('tasks')}>Задания</button><button aria-pressed={metric==='minutes'} onClick={()=>setMetric('minutes')}>Минуты</button></div></div>
      {metric==='minutes'&&!stats.hasTime?<p className="statistics-empty">Время начнёт отображаться после активной работы в уроках. Открытая без действий вкладка не учитывается.</p>:stats.timeline.length===0?<p className="statistics-empty">За этот период пока нет сохранённых действий.</p>:<div className="statistics-bars">{stats.timeline.map((item,index)=>{const value=metric==='tasks'?item.tasks:item.minutes;return <div className="statistics-bar-cell" key={index} tabIndex={0} aria-label={`${item.label}: ${value} ${metric==='tasks'?'проверок':'минут'}`} title={`${item.label}: ${value} ${metric==='tasks'?'проверок':'минут'}`}><span className="statistics-bar" style={{height:`${Math.max(value?5:0,value/max*100)}%`}}/><small>{item.label}</small></div>;})}</div>}
    </section>
    <div className="statistics-cards">{cards.map(({icon:Icon,label,value,hint})=><div className="statistics-card panel" key={label} title={hint}><Icon size={19}/><strong>{value}</strong><span>{label}</span>{hint&&<small>{hint}</small>}</div>)}</div>
    <div className="statistics-details"><section className="statistics-section panel"><h2>Языки программирования</h2>{stats.languages.length?stats.languages.slice(0,6).map(([id,count])=><div className="statistics-topic" key={id}><span>{languages.find(item=>item.id===id)?.title??id}</span><strong>{count} действий</strong></div>):<p>Пока нет данных за выбранный период.</p>}</section>
    <section className="statistics-section panel"><h2>Темы</h2>{stats.topics.length?stats.topics.slice(0,6).map(topic=><div className="statistics-topic" key={topic.title}><div><span>{topic.title}</span><strong>{topic.percent}%</strong></div><div className="statistics-topic-track"><span style={{width:`${topic.percent}%`}}/></div><small>{topic.passed} из {topic.attempts} проверок</small></div>):<p>Результаты тем появятся после первых проверок.</p>}</section></div>
    <section className="statistics-section panel"><h2>Динамика ответов</h2><p>Доля успешных проверок по сохранённым попыткам. Оценки за уроки раньше не записывались.</p>{stats.timeline.some(item=>item.attempts)?<div className="statistics-line"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Динамика правильных ответов"><polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>{stats.timeline.map((item,index)=>item.attempts?<circle key={index} cx={stats.timeline.length===1?50:5+index*90/(stats.timeline.length-1)} cy={90-item.passed/item.attempts*80} r="2" fill="var(--accent)"><title>{item.label}: {Math.round(item.passed/item.attempts*100)}% верно</title></circle>:null)}</svg></div>:<p>Данных для графика пока нет.</p>}</section>
    {isPro&&<section className="statistics-section statistics-pro panel"><h2><Gauge size={20}/>Расширенная аналитика Pro</h2><div className="statistics-pro-grid"><div><h3>Сильные темы</h3><p>{stats.strong.length?stats.strong.map(topic=>topic.title).join(', '):'Пока недостаточно проверок.'}</p></div><div><h3>Что повторить</h3><p>{stats.weak.length?stats.weak.map(topic=>topic.title).join(', '):'Слабые темы пока не выявлены.'}</p></div><div><h3>Ошибки по заданиям</h3>{Object.entries(stats.errors).length?Object.entries(stats.errors).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([kind,count])=><p key={kind}>{kindLabel[kind]??kind}: {count}</p>):<p>Ошибок в выбранном периоде нет.</p>}</div><div><h3>Рекомендация</h3><p>{stats.weak[0]?`Повтори тему «${stats.weak[0].title}» и затем попробуй новое задание без подсказки.`:'Продолжай занятия; рекомендация появится после нескольких проверок по одной теме.'}</p></div></div></section>}
  </div>;
}
