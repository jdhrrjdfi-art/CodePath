export type GlassQuality = 'auto' | 'high' | 'medium' | 'low';
export interface Glass {
  enabled: boolean;
  lens: boolean;
  press: boolean;
  refraction: number;
  frost: number;
  blur: number;
  edge: number;
  quality: GlassQuality;
}
export const clearGlass: Glass = {
  enabled:true, lens:true, press:true, refraction:70, frost:10, blur:0, edge:30, quality:'auto',
};

export function glassSettings(input?: Partial<Glass>): Glass {
  const percent = (key: 'refraction'|'frost'|'blur'|'edge') => {
    const n = input?.[key];
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(100,Math.max(0,Math.round(n))) : clearGlass[key];
  };
  return {
    enabled:input?.enabled !== false, lens:input?.lens !== false, press:input?.press !== false,
    quality:input?.quality === 'high' || input?.quality === 'medium' || input?.quality === 'low' ? input.quality : 'auto',
    refraction:percent('refraction'), frost:percent('frost'), blur:percent('blur'), edge:percent('edge'),
  };
}

export function effectiveGlassQuality(quality: GlassQuality) {
  if (quality !== 'auto') return quality;
  const modest = typeof navigator !== 'undefined' && ((navigator.hardwareConcurrency || 8) <= 4 ||
    ((navigator as Navigator & {deviceMemory?:number}).deviceMemory ?? 8) <= 4);
  return modest ? 'medium' : 'high';
}

// Only the filter strength changes while scrubbing. Lens geometry stays cached.
export function applyGlass(input?: Partial<Glass>) {
  const g = glassSettings(input), root = document.documentElement;
  const quality = effectiveGlassQuality(g.quality);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)').matches;
  const active = g.enabled && !reduced;
  const strength = active && quality !== 'low' ? g.refraction / 70 : 0;
  const attributes = {
    glass:active ? quality : 'off', lens:active && g.lens ? 'on' : 'off',
    liquidPress:g.press ? 'on' : 'off', bend:String(strength),
  };
  const changed = root.dataset.bend !== attributes.bend;
  for (const [key,value] of Object.entries(attributes)) if (root.dataset[key] !== value) root.dataset[key] = value;
  root.style.setProperty('--glass-frost', g.frost+'%');
  root.style.setProperty('--glass-blur', (active && quality !== 'low' ? g.blur * (quality === 'medium' ? .07 : .14) : 0)+'px');
  root.style.setProperty('--glass-edge', (active ? g.edge : 0)+'%');
  if (changed) document.querySelectorAll?.('feDisplacementMap[data-travel]').forEach(node => {
    node.setAttribute('scale',String(Number(node.getAttribute('data-travel')) * strength));
  });
}
