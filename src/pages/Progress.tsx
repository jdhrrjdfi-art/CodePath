import './progress-layout.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, BookOpen, CheckCheck, Clock3, Gauge, Target } from 'lucide-react';
import { useLearning } from '../state/learning-context';
import { useAccounts } from '../accounts/account-context';
import { languages } from '../content/catalog';
import { learningStatistics, type StatisticsPeriod } from '../learning/statistics';
import { surfaceMotion } from '../appearance/motion';
import { t, useInterfaceLanguage } from '../i18n/locale';

const periods: {id:StatisticsPeriod;label:string}[] = [{id:'week',label:'Неделя'},{id:'month',label:'Месяц'},{id:'year',label:'Год'},{id:'all',label:'Всё время'}];
const kindLabel:Record<string,string> = {'single-choice':'Один ответ','multiple-choice':'Несколько ответов','find-error':'Анализ кода','repair-code':'Исправление кода','write-code':'Свой код','remove-line':'Поиск лишней строки',code:'Проверка кода',unknown:'Другие задания'};

export function Progress({knowledge=false}:{knowledge?:boolean}) {
  const {profile}=useLearning();
  const isPro=useAccounts().user?.tier==='pro';
  const [period,setPeriod]=useState<StatisticsPeriod>('week');
  const [metric,setMetric]=useState<'tasks'|'minutes'>('tasks');
  const language=useInterfaceLanguage();
  const chart=useRef<HTMLElement>(null);
  const stats=useMemo(()=>learningStatistics(profile,period,Date.now(),language),[profile,period,language]);
  const answerBuckets=stats.timeline.filter(item=>item.attempts>0);
  const bars=metric==='tasks'?answerBuckets:stats.timeline.filter(item=>item.seconds>0);
  const valueOf=(item:typeof bars[number])=>metric==='tasks'?item.tasks:item.seconds/60;
  const max=Math.max(...bars.map(valueOf),0);
  const display=(n:number)=>Math.round(n)||'<1';
  const errors=Object.entries(stats.errors).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const barSignature=bars.map(item=>item.label+':'+valueOf(item)).join('|');
  useLayoutEffect(() => {
    const bars = chart.current?.querySelectorAll('.statistics-bar');
    if (!bars) return;
    const motion = Array.from(bars, (bar, index) =>
      surfaceMotion(bar, 'chart-bar', Math.min(index * 28, 180)));
    return () => motion.forEach(cancel => cancel());
  }, [period, metric, barSignature]);
  const points=answerBuckets.map((item,index)=>`${answerBuckets.length===1?50:8+index*84/(answerBuckets.length-1)},${90-item.passed/item.attempts*80}`).join(' ');
  const cards=[
    stats.hasTime
      ? {icon:Clock3,label:'Активное обучение',value:display(stats.seconds/60)+' '+t('мин')}
      : {icon:BarChart3,label:'Заданий проверено',value:stats.attempts},
    {icon:BookOpen,label:'Уроков пройдено',value:stats.lessons},
    {icon:CheckCheck,label:'Заданий выполнено',value:stats.tasks},
    {icon:Target,label:'Верных ответов',value:stats.accuracy?stats.accuracy+'%':null},
  ].filter(item=>item.value);
  return <div className="progress-page statistics-page">
    <header className="statistics-heading"><BarChart3 size={29} aria-hidden="true"/><h1>{t(knowledge?'Мои знания':'Твоя статистика')}</h1></header>
    <div className="statistics-periods" role="group" aria-label={t('Период статистики')}>{periods.map(item=><button key={item.id} type="button" aria-pressed={period===item.id} onClick={()=>setPeriod(item.id)}>{t(item.label)}</button>)}</div>
    {!stats.attempts&&!stats.hasTime&&!stats.lessons&&<section className="statistics-intro panel">
      <p>{t('За этот период занятий пока нет')}</p>
      <a className="button button-secondary" href="#/learn">{t('Открыть мой путь')}</a>
    </section>}
    {(stats.attempts>0||stats.hasTime)&&<section ref={chart} className="statistics-chart panel" aria-label={t('Активность обучения')}>
      <div className="statistics-chart-head">
        <div>{stats.hasTime&&metric==='tasks'&&stats.attempts>0
          ? <><span>{t('Заданий проверено')}</span><strong>{stats.attempts}</strong></>
          : <span>{t('Активность обучения')}</span>}</div>
        <div className="statistics-metrics" role="group" aria-label={t('Показатель графика')}>
          <button aria-pressed={metric==='tasks'} onClick={()=>setMetric('tasks')}>{t('Задания')}</button>
          <button aria-pressed={metric==='minutes'} onClick={()=>setMetric('minutes')}>{t('Минуты')}</button>
        </div>
      </div>
      {bars.length===0?<p role="status">{t(metric==='minutes'?'Время появится после первого занятия':'Пока нет проверенных ответов')}</p>:
        <div className="statistics-bars" key={period+metric}>
          {bars.map((item,index)=>{
            const value=valueOf(item);
            const label=item.label+' · '+display(value)+' '+t(metric==='tasks'?'проверок':'минут');
            return <div className="statistics-bar-cell" key={index} tabIndex={0} aria-label={label} title={label}>
              <span className="bar-track"><span className="statistics-bar" style={{height:Math.min(100,Math.max(5,value/max*100))+'%'}}/></span>
              <b className="bar-value">{display(value)}</b><small>{item.label}</small>
            </div>;
          })}
        </div>}
    </section>}
    {cards.length>0&&<div className="statistics-cards">{cards.map(({icon:Icon,label,value})=>
      <div className="statistics-card panel" key={label}>
        <span className="stat-icon"><Icon size={19}/></span><strong>{value}</strong><span>{t(label)}</span>
        {Icon===Target&&<span className="accuracy-track" aria-hidden="true"><span style={{width:stats.accuracy+'%'}}/></span>}
      </div>)}</div>}
    {(stats.languages.length>0||stats.topics.length>0)&&<div className="statistics-details">
      {stats.languages.length>0&&<section className="statistics-section panel"><h2>{t("Языки программирования")}</h2>
        {stats.languages.slice(0,6).map(([id,count])=><div className="statistics-topic" key={id}>
          <span>{languages.find(item=>item.id===id)?.title??id}</span><strong>{count}</strong>
        </div>)}
      </section>}
      {stats.topics.length>0&&<section className="statistics-section panel"><h2>{t("Темы")}</h2>
        {stats.topics.slice(0,6).map(topic=><div className="statistics-topic" key={topic.title}>
          <div><span>{topic.title}</span>{topic.percent>0&&<strong>{topic.percent}%</strong>}</div>
          {topic.percent>0?<><div className="statistics-topic-track"><span style={{width:topic.percent+'%'}}/></div>
            <small>{topic.passed} / {topic.attempts}</small></>:<small>{t('Повторить тему')}</small>}
        </div>)}
      </section>}
    </div>}
    {answerBuckets.length>=2&&answerBuckets.some(item=>item.passed>0)&&<section className="statistics-section panel">
      <h2>{t('Динамика ответов')}</h2><p>{t('Доля верных ответов')}</p>
      <div key={period} className="statistics-line"><div className="statistics-line-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div><div className="statistics-line-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${t('Доля верных ответов по датам:')} ${answerBuckets[0].label} · ${answerBuckets.at(-1)!.label}`}><line x1="8" x2="92" y1="10" y2="10" stroke="var(--border)" strokeDasharray="1 2"/><line x1="8" x2="92" y1="50" y2="50" stroke="var(--border)" strokeDasharray="1 2"/><line x1="8" x2="92" y1="90" y2="90" stroke="var(--border)" strokeDasharray="1 2"/><polygon points={`8,90 ${points} 92,90`} fill="var(--accent-soft)"/><polyline strokeLinejoin="round" points={points} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>{answerBuckets.map((item,index)=><path key={index} d={`M${8+index*84/(answerBuckets.length-1)} ${90-item.passed/item.attempts*80}h.001`} stroke="var(--accent)" strokeLinecap="round" strokeWidth="8" vectorEffect="non-scaling-stroke"><title>{item.label}: {Math.round(item.passed/item.attempts*100)}% {t('верно')} ({item.passed} {t('из')} {item.attempts})</title></path>)}</svg><div className="statistics-line-dates" aria-hidden="true"><span>{answerBuckets[0].label}</span><span>{answerBuckets.at(-1)!.label}</span></div></div></div>
    </section>}
    {isPro&&(stats.strong.length>0||stats.weak.length>0||errors.length>0)&&<section className="statistics-section statistics-pro panel">
      <h2><Gauge size={20}/>{t("Расширенная аналитика Pro")}</h2>
      <div className="statistics-pro-grid">
        {stats.strong.length>0&&<div><h3>{t("Сильные темы")}</h3><p>{stats.strong.map(topic=>topic.title).join(', ')}</p></div>}
        {stats.weak.length>0&&<div><h3>{t("Что повторить")}</h3><p>{stats.weak.map(topic=>topic.title).join(', ')}</p></div>}
        {errors.length>0&&<div><h3>{t("Ошибки по заданиям")}</h3>{errors.map(([kind,count])=><p key={kind}>{t(kindLabel[kind]??kind)} · {count}</p>)}</div>}
        {stats.weak[0]&&<div><h3>{t("Рекомендация")}</h3><p>{t('Повтори тему')} «{stats.weak[0].title}»</p></div>}
      </div>
    </section>}
  </div>;
}
