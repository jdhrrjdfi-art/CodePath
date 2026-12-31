// Each column stores its share of the deposited snow, in CSS pixel units.
// Packing limits apparent depth without dropping the mass of new impacts.
export const depth = (mass:number) => 18 * -Math.expm1(-mass/18);

export function deposit(snow:Float64Array, x:number, diameter:number) {
  if (x<0 || x>=snow.length) return;
  const radius = Math.ceil(2+diameter*.88);
  const start = Math.max(0,x-radius), end = Math.min(snow.length-1,x+radius);
  const weight = (i:number) => (1+Math.cos(Math.PI*(i-x)/radius))*.5;
  let total = 0;
  for (let i=start;i<=end;i++) total+=weight(i);
  // Crystals have a wider outline but less dense arms than solid flakes.
  const area = Math.PI*diameter*diameter*.25*(diameter>=8 ? .7 : 1.28);
  for (let i=start;i<=end;i++) snow[i]+=area*weight(i)/total;
}

// Evaluate both sides from the same state to avoid a directional bias.
// Above the angle of repose grains slide downhill. A small local diffusion
// rounds the crest during the first moments of settling.
export function settle(snow:Float64Array, flux:Float64Array, softness:number) {
  let moving = false;
  for (let i=0;i<snow.length-1;i++) {
    const slope = snow[i]-snow[i+1];
    const excess = Math.max(0,Math.abs(slope)-.48);
    flux[i] = Math.sign(slope)*excess*.29 + slope*softness*.13;
    if (excess>.012) moving=true;
  }
  for (let i=0;i<snow.length-1;i++) {
    snow[i]-=flux[i];
    snow[i+1]+=flux[i];
  }
  return moving;
}
