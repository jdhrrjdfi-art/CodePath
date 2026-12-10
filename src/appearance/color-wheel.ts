export interface HSVColor { h: number; s: number; v: number }
export function hsvFromWheelPointer(x: number, y: number, rect: Pick<DOMRect,'left'|'top'|'width'|'height'>, current: HSVColor): HSVColor {
  const rx=Math.max(1,rect.width/2),ry=Math.max(1,rect.height/2),dx=(x-(rect.left+rx))/rx,dy=(y-(rect.top+ry))/ry,distance=Math.min(1,Math.hypot(dx,dy));
  // Ease saturation in from the neutral center. A linear radius makes a tiny
  // pointer offset visibly tinted even though the marker still looks centered.
  return {...current,h:(Math.atan2(dy,dx)*180/Math.PI+450)%360,s:distance**1.25};
}
export function brightnessFromWheelPointer(y: number, rect: Pick<DOMRect,'top'|'height'>) {
  const position=Math.max(0,Math.min(1,(y-rect.top)/Math.max(1,rect.height)));
  // Preserve a small floor so deep colors stay distinguishable from black,
  // while moving more of the useful darkening into the middle of the track.
  return 1-.985*Math.pow(position,.8);
}

export function colorFromHsv(h:number,s:number,v:number) {
  const hue=((h%360)+360)%360,saturation=Math.max(0,Math.min(1,s)),value=Math.max(0,Math.min(1,v));
  const c=value*saturation,x=c*(1-Math.abs((hue/60)%2-1)),m=value-c;
  const [r,g,b]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
  return '#'+[r,g,b].map(channel=>Math.round((channel+m)*255).toString(16).padStart(2,'0')).join('');
}

export function hsvFromColor(hex:string):HSVColor {
  const normalized=hex.startsWith('#')?hex.slice(1):hex;
  if(!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized))return {h:0,s:0,v:1};
  const expanded=normalized.length===3?[...normalized].map(value=>value+value).join(''):normalized;
  const [r,g,b]=expanded.match(/../g)!.map(value=>parseInt(value,16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  const h=delta===0?0:max===r?60*(((g-b)/delta)%6):max===g?60*((b-r)/delta+2):60*((r-g)/delta+4);
  return {h:(h+360)%360,s:max===0?0:delta/max,v:max};
}
