import { useState } from 'react';
import type { TheoryVisualization as TheoryVisualizationData } from '../domain/dynamic';
import { t } from '../i18n/locale';
import { Button } from './ui';

export function TheoryVisualization({ data }: { data: TheoryVisualizationData }) {
  if (data.kind === 'numeric-slider') return <NumericSlider key={data.title} data={data} />;
  if (data.kind === 'array-explorer') return <ArrayExplorer key={data.title} data={data} />;
  if (data.kind === 'condition-flow') return <ConditionFlow key={data.title} data={data} />;
  return <CodeTrace key={data.title} data={data} />;
}

function NumericSlider({ data }: { data: Extract<TheoryVisualizationData, { kind: 'numeric-slider' }> }) {
  const [value, setValue] = useState(data.value);
  const result = data.operation === 'add' ? value + data.operand : data.operation === 'subtract' ? value - data.operand : value * data.operand;
  const operation = data.operation === 'add' ? '+' : data.operation === 'subtract' ? '−' : '×';
  const calculate=(number:number)=>data.operation==='add'?number+data.operand:data.operation==='subtract'?number-data.operand:number*data.operand;
  const low=Math.min(calculate(data.min),calculate(data.max)), high=Math.max(calculate(data.min),calculate(data.max));
  const point=(number:number)=>`${12+(number-data.min)/(data.max-data.min)*276},${88-(calculate(number)-low)/Math.max(1,high-low)*76}`;
  return <figure className="theory-visualization">
    <figcaption>{t(data.title)}</figcaption>
    <label className="theory-slider-label"><span>{t(data.label)}: <strong>{value}</strong></span>
      <input type="range" min={data.min} max={data.max} step={data.step} value={value} aria-label={t(data.label)} onChange={event => setValue(Number(event.currentTarget.value))} />
      <span className="theory-slider-range"><span>{data.min}</span><span>{data.max}</span></span>
    </label>
    <label className="theory-number-edit">{t('Изменить значение')}<input type="number" min={data.min} max={data.max} step={data.step} value={value} onChange={event => { const next=Number(event.currentTarget.value); if (Number.isFinite(next)) setValue(Math.max(data.min,Math.min(data.max,next))); }} /></label>
    <svg className="theory-plot" viewBox="0 0 300 100" role="img" aria-label={t(data.resultLabel)+`: ${result}`}><path d={`M ${point(data.min)} L ${point(data.max)}`} fill="none" stroke="currentColor" strokeWidth="3"/><circle cx={12+(value-data.min)/(data.max-data.min)*276} cy={88-(result-low)/Math.max(1,high-low)*76} r="6" fill="var(--accent)"/></svg>
    <output aria-live="polite" className="theory-visualization-result">{t(data.resultLabel)} <code>{value} {operation} {data.operand} = <strong>{result}</strong></code></output>
  </figure>;
}

function ArrayExplorer({ data }: { data: Extract<TheoryVisualizationData, { kind: 'array-explorer' }> }) {
  const [values,setValues]=useState(data.values);
  const result=data.operation==='sum'?values.reduce((sum,value)=>sum+value,0):Math.max(...values);
  return <figure className="theory-visualization"><figcaption>{t(data.title)}</figcaption>
    <div className="theory-array" aria-label={t(data.label)}>{values.map((value,index)=><label key={index}><span>{t('Индекс')} {index}</span><input type="number" min={-100} max={100} value={value} onChange={event=>{const next=Number(event.currentTarget.value);if(Number.isFinite(next))setValues(current=>current.map((item,position)=>position===index?Math.max(-100,Math.min(100,Math.trunc(next))):item));}} /></label>)}</div>
    <output aria-live="polite" className="theory-visualization-result">{data.operation==='sum'?t('Сумма'):t('Максимум')}: <strong>{result}</strong></output>
  </figure>;
}

function ConditionFlow({ data }: { data: Extract<TheoryVisualizationData, { kind: 'condition-flow' }> }) {
  const [value,setValue]=useState(data.value);
  const yes=value>=data.threshold;
  return <figure className="theory-visualization"><figcaption>{t(data.title)}</figcaption>
    <label className="theory-slider-label"><span>{t(data.label)}: <strong>{value}</strong></span><input type="range" min={data.min} max={data.max} value={value} onChange={event=>setValue(Number(event.currentTarget.value))}/></label>
    <div className="theory-flow" aria-label={t('Схема условия')}><span>{t('Начало')}</span><span>{t(data.label)} ≥ {data.threshold}?</span><strong>{yes?t(data.whenTrue):t(data.whenFalse)}</strong></div>
    <output aria-live="polite" className="theory-visualization-result">{yes?t('Условие истинно'):t('Условие ложно')}: <strong>{yes?t(data.whenTrue):t(data.whenFalse)}</strong></output>
  </figure>;
}

function CodeTrace({ data }: { data: Extract<TheoryVisualizationData, { kind: 'code-trace' }> }) {
  const [step, setStep] = useState(0);
  const current = data.steps[step];
  return <figure className="theory-visualization">
    <figcaption>{t(data.title)}</figcaption>
    <div className="theory-trace-map" aria-label={t('Шаги выполнения')}>{data.steps.map((item,index)=><button key={index} type="button" aria-current={index===step?'step':undefined} onClick={()=>setStep(index)}>{index+1}<span>{t(item.label)}</span></button>)}</div>
    <div key={step} className="theory-trace-step" aria-live="polite"><span>{t('Шаг')} {step + 1} {t('из')} {data.steps.length}</span><h4>{t(current.label)}</h4><p>{t(current.detail)}</p></div>
    <div className="theory-trace-controls">
      <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>{t('Предыдущий шаг')}</Button>
      <Button variant="secondary" disabled={step === data.steps.length - 1} onClick={() => setStep(step + 1)}>{t('Следующий шаг')}</Button>
    </div>
  </figure>;
}
