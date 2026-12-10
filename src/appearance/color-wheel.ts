export interface HSVColor { h: number; s: number; v: number }
export function hsvFromWheelPointer(x: number, y: number, rect: Pick<DOMRect,'left'|'top'|'width'|'height'>, current: HSVColor): HSVColor {
  const rx=Math.max(1,rect.width/2),ry=Math.max(1,rect.height/2),dx=(x-(rect.left+rx))/rx,dy=(y-(rect.top+ry))/ry,distance=Math.hypot(dx,dy);
  return {...current,h:(Math.atan2(dy,dx)*180/Math.PI+450)%360,s:distance<.025?0:Math.min(1,distance)};
}
export function brightnessFromWheelPointer(y: number, rect: Pick<DOMRect,'top'|'height'>) {
  const position=Math.max(0,Math.min(1,(y-rect.top)/Math.max(1,rect.height)));
  return 1-.95*Math.pow(position,1.08);
}
