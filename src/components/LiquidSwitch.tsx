type Props = { label:string; checked:boolean; disabled?:boolean; onChange:(next:boolean)=>void };

export function LiquidSwitch({label, checked, disabled, onChange}:Props) {
  return <button className="toggle liquid-switch" type="button" role="switch" aria-label={label}
    aria-checked={checked} disabled={disabled} onClick={()=>onChange(!checked)}>
    <span aria-hidden="true"/>
  </button>;
}
