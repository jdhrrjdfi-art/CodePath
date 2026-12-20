import { memo, useLayoutEffect, useId, useRef, useState } from 'react';

// The two maps share a rounded-rectangle normal field. Only geometry and
// studio light are cached. The browser refracts the actual scene each frame.
function lensMaps(width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const offsets = ctx.createImageData(width, height);
  const reflection = ctx.createImageData(width, height);
  const depth = Math.min(radius, height * .26, 23);
  const travel = depth * 1.32;
  const ior = 1.48;
  const f0 = ((ior - 1) / (ior + 1)) ** 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = 4 * (y * width + x);
    offsets.data[i] = offsets.data[i + 1] = 128;
    offsets.data[i + 3] = 255;
    const u = x + .5 - width / 2, v = y + .5 - height / 2;
    const dx = Math.max(0, Math.abs(u) - (width / 2 - radius));
    const dy = Math.max(0, Math.abs(v) - (height / 2 - radius));
    if (!dx && !dy) continue;
    const distance = Math.hypot(dx, dy);
    const inset = radius - distance;
    if (inset >= depth) continue;
    const nx = Math.sign(u) * dx / distance, ny = Math.sign(v) * dy / distance;
    // Snell refraction through a convex shoulder into a flat reading plane.
    const sin = Math.min(1, 1 - inset / depth);
    const cos = Math.sqrt(1 - sin * sin);
    const angle = Math.asin(sin) - Math.asin(sin / ior);
    const bend = Math.min(1, Math.tan(angle) * (.76 + .24 * cos));
    offsets.data[i] -= nx * bend * 127 * height / width;
    offsets.data[i + 1] -= ny * bend * 127;

    // Pixels outside the contour can be exposed while a shared profile
    // stretches to fit a new aspect ratio. Never light that region.
    if (inset < 0) continue;
    // Schlick reflectance plus two opposing soft light sources. Vary the
    // incident direction across the face so glints wrap around the corners.
    const fresnel = f0 + (1 - f0) * (1 - cos) ** 5;
    const light = -.54 * nx - .84 * ny;
    const along = .5 + .5 * Math.cos(5 * (u / width - v / height));
    const specular = Math.max(0, Math.abs(light) * sin * .78 + cos * .626) ** 16;
    const edge = Math.exp(-inset * 1.15);
    const power = (light > 0 ? 1 : .78) * (.4 + .6 * along);
    const alpha = power * (edge * .72 + fresnel * sin + specular * .38);
    reflection.data[i] = light > 0 ? 222 : 255;
    reflection.data[i + 1] = light > 0 ? 243 : 229;
    reflection.data[i + 2] = 255;
    reflection.data[i + 3] = 255 * Math.min(.85, alpha);
  }
  ctx.putImageData(offsets, 0, 0);
  const displacement = canvas.toDataURL();
  ctx.putImageData(reflection, 0, 0);
  return { displacement, light: canvas.toDataURL(), scale: 2 * travel / height };
}

const maps = new Map<string, ReturnType<typeof lensMaps>>();
function profile(id: string, width: number, height: number, radius: number) {
  const key = [width, height, radius].join(':');
  if (!maps.has(key)) {
    if (maps.size >= 16) maps.delete(maps.keys().next().value!);
    maps.set(key, lensMaps(width, height, radius));
  }
  const map = maps.get(key);
  if (!map) return null;
  return <filter key={id} id={id} primitiveUnits="objectBoundingBox" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
    <feImage href={map.displacement} width="1" height="1" preserveAspectRatio="none" result="rim" />
    <feDisplacementMap in="SourceGraphic" in2="rim" scale={map.scale} xChannelSelector="R" yChannelSelector="G" result="scene" />
    <feImage href={map.light} width="1" height="1" preserveAspectRatio="none" result="light" />
    <feComposite in="light" in2="scene" operator="over" />
  </filter>;
}

const supported = () => typeof SVGFEDisplacementMapElement !== 'undefined' && CSS.supports('backdrop-filter', 'url(#cp-glass-rim)');
export const GlassOptics = memo(function GlassOptics() {
  if (!supported()) return null;
  return <svg width="0" height="0" style={{position:'absolute'}} aria-hidden="true" focusable="false">
    <defs>
      {profile('cp-glass-rim', 320, 200, 26)}
      {profile('cp-glass-wide', 320, 112, 26)}
      {profile('cp-glass-bar', 270, 46, 16)}
    </defs>
  </svg>;
});

// ResizeObserver measures layout, independent of press/drag transforms.
export const GlassLens = memo(function GlassLens() {
  const id = 'cp-glass-rim-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<[number, number, number]>();
  useLayoutEffect(() => {
    const tile = svg.current?.parentElement;
    if (!tile) return;
    const measure = () => {
      const width = tile.offsetWidth, height = tile.offsetHeight;
      if (width < 52 || height < 52 || width * height > 320000) {
        setSize(undefined);
        return;
      }
      const radius = parseFloat(getComputedStyle(tile).borderTopLeftRadius) || 26;
      setSize(old => old && old[0] === width && old[1] === height && old[2] === radius ? old : [width, height, radius]);
    };
    measure();
    let timer = 0;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(measure, 90);
    });
    observer.observe(tile, {box:'border-box'});
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, []);
  useLayoutEffect(() => {
    const tile = svg.current?.parentElement;
    if (!tile || !size) return;
    tile.style.setProperty('--tile-optics', 'url(#' + id + ')');
    return () => { tile.style.removeProperty('--tile-optics'); };
  }, [size, id]);
  if (!supported() || typeof ResizeObserver === 'undefined') return null;
  return <svg ref={svg} aria-hidden="true" focusable="false" style={{position:'absolute',width:0,height:0,pointerEvents:'none'}}>
    <defs>{size && profile(id, ...size)}</defs>
  </svg>;
});
