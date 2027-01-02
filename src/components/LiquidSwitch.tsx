type Props = { label:string; checked:boolean; disabled?:boolean; describedBy?:string; onChange:(next:boolean)=>void };

export function LiquidSwitch({label, checked, disabled, describedBy, onChange}:Props) {
  return <button className="toggle liquid-switch" type="button" role="switch" aria-label={label}
    aria-checked={checked} aria-describedby={describedBy} disabled={disabled} onClick={()=>onChange(!checked)}>
    <span aria-hidden="true"/>
  </button>;
}
