import { useEffect, useId, useRef } from 'react';
import { t } from '../i18n/locale';

export function EmailCodeInput({value,onChange,onComplete,disabled,verified}:{value:string;onChange:(value:string)=>void;onComplete:(value:string)=>void;disabled:boolean;verified:boolean}) {
  const id=useId(),complete=useRef(onComplete),submitted=useRef('');complete.current=onComplete;
  useEffect(()=>{
    if(value.length!==6){submitted.current='';return;}
    if(!disabled&&!verified&&submitted.current!==value){submitted.current=value;complete.current(value);}
  },[value,disabled,verified]);
  return <label className="email-code-label" htmlFor={id}>{t('Код из письма')}
    <span className="email-code-input" data-verified={verified||undefined} aria-busy={disabled&&!verified}>
      <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} onPaste={event=>{
        const text=event.clipboardData.getData('text').trim();
        if(/^\d{1,5}$/.test(text))return;
        // Never let maxLength truncate a longer clipboard value into a valid code.
        event.preventDefault();
        const digits=text.replace(/[\s-]/g,'');
        if(/^\d+$/.test(digits)){
          if(digits.length===6)onChange(digits);
          return;
        }
        const codes=text.match(/\b(?:\d{6,}|\d{3}[\s-]\d{3})\b/g);
        if(codes?.length===1){
          const code=codes[0].replace(/[\s-]/g,'');
          if(code.length===6)onChange(code);
        }
      }} aria-label={t('Код из письма')} data-typing-motion="off" value={value} onChange={event=>onChange(event.target.value.replace(/\D/g,'').slice(0,6))} disabled={disabled} autoFocus/>
      <span className="email-code-cells" aria-hidden="true">{Array.from({length:6},(_,index)=><span className="email-code-cell" data-filled={Boolean(value[index])||undefined} key={index}><b key={value[index]??'empty'}>{value[index]??''}</b></span>)}</span>
    </span>
  </label>;
}
