import { backgroundParticles, backgroundQuality, particlePosition, type BackgroundParticle, type BackgroundPreset } from './backgrounds';

export interface BackgroundOptions { preset: BackgroundPreset; accent: string; theme: 'light' | 'dark'; motion: boolean; level: string }
const channels = (hex: string) => hex.slice(1).match(/../g)!.map(value => parseInt(value, 16));
const color = (rgb: number[], alpha: number) => `rgba(${rgb.join(',')},${alpha})`;

export function drawBackground(context: CanvasRenderingContext2D, width: number, height: number, time: number, options: BackgroundOptions, particles: BackgroundParticle[]) {
  context.clearRect(0, 0, width, height);
  if (options.preset === 'none') return;
  const rgb = channels(options.accent), alternate = [rgb[2], rgb[1], rgb[0]], dark = options.theme === 'dark';
  // Dark accents need less dilution on the light canvas to retain the same depth.
  const strength = dark ? 1 : 1.35;
  const glow = (x: number, y: number, radius: number, shade: number[], alpha: number) => {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color(shade, alpha * strength)); gradient.addColorStop(1, color(shade, 0));
    context.fillStyle = gradient; context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  glow(width * (.22 + Math.sin(time * .19) * .12), height * (.28 + Math.cos(time * .14) * .14), Math.max(width, height) * .58, rgb, dark ? .15 : .21);
  glow(width * (.82 + Math.cos(time * .16) * .1), height * (.72 + Math.sin(time * .17) * .16), Math.max(width, height) * .44, alternate, dark ? .12 : .16);

  if (options.preset === 'flow') {
    const bands = 3;
    for (let index = 0; index < bands; index++) {
      const phase = time * .24 + index * .85;
      const y = height * (.2 + index * .13) + Math.sin(phase) * height * .13;
      const wave = Math.sin(phase + 1.7) * height * .32;
      const gradient = context.createLinearGradient(0, y, width, height - y);
      gradient.addColorStop(0, color(rgb, 0)); gradient.addColorStop(.35, color(index % 2 ? alternate : rgb, .065 * strength)); gradient.addColorStop(1, color(alternate, 0));
      context.beginPath(); context.moveTo(-width * .15, y);
      context.bezierCurveTo(width * .25, y - wave, width * .52, y + wave, width * 1.15, height * .85 - y * .2);
      context.lineTo(width * 1.15, height * .85 - y * .2 + height * .16);
      context.bezierCurveTo(width * .52, y + wave + height * .12, width * .25, y - wave + height * .1, -width * .15, y + height * .12);
      context.closePath(); context.fillStyle = gradient; context.fill();
      context.beginPath(); context.moveTo(-width * .15, y);
      context.bezierCurveTo(width * .25, y - wave, width * .52, y + wave, width * 1.15, height * .85 - y * .2);
      context.strokeStyle = color(rgb, .17 * strength); context.lineWidth = 1; context.stroke();
    }
  }

  if (options.preset === 'aurora') {
    context.save(); context.translate(width * .5, height * .5); context.rotate(-.35); context.translate(-width * .5, -height * .5);
    for (let index = 0; index < 5; index++) {
      const phase = time * .27 + index * .9, x = width * (.06 + index * .2) + Math.sin(phase) * width * .09;
      const wave = Math.cos(phase + 1) * width * .19, thickness = width * .17;
      const gradient = context.createLinearGradient(x - thickness, 0, x + thickness, 0);
      gradient.addColorStop(0, color(rgb, 0)); gradient.addColorStop(.55, color(index % 2 ? alternate : rgb, .16 * strength)); gradient.addColorStop(1, color(alternate, 0));
      context.beginPath(); context.moveTo(x, -height * .3);
      context.bezierCurveTo(x + wave, height * .2, x - wave, height * .65, x + wave * .4, height * 1.3);
      context.lineTo(x + wave * .4 + thickness, height * 1.3);
      context.bezierCurveTo(x - wave + thickness, height * .65, x + wave + thickness, height * .2, x + thickness, -height * .3);
      context.closePath(); context.fillStyle = gradient; context.fill();
    }
    context.restore();
  }

  if (options.preset === 'orbits') {
    context.save(); context.translate(width * .42, height * .56); context.rotate(-.45 + Math.sin(time * .1) * .1);
    for (let index = 0; index < 4; index++) {
      const radius = Math.min(width, height) * (.23 + index * .13), angle = time * (.1 + index * .025) + index * 1.5;
      context.beginPath(); context.ellipse(0, 0, radius * 1.55, radius * .7, 0, 0, Math.PI * 2);
      context.strokeStyle = color(rgb, (.11 + index * .02) * strength); context.lineWidth = 1; context.stroke();
      const x = Math.cos(angle) * radius * 1.55, y = Math.sin(angle) * radius * .7;
      context.beginPath(); context.arc(x, y, 4, 0, Math.PI * 2); context.fillStyle = color(rgb, .8 * strength); context.fill();
      context.beginPath(); context.arc(x, y, 9, 0, Math.PI * 2); context.fillStyle = color(rgb, .1 * strength); context.fill();
    }
    context.restore();
  }

  const points = particles.map(particle => ({ ...particlePosition(particle, time, width, height), particle }));
  if (options.preset === 'constellation') {
    const reach = Math.min(180, width * .24);
    for (let first = 0; first < points.length; first++) {
      let links = 0;
      for (let second = first + 1; second < points.length && links < 3; second++) {
        const a = points[first], b = points[second], distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance >= reach) continue;
        context.beginPath(); context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
        context.strokeStyle = color(rgb, (1 - distance / reach) * .32 * strength); context.lineWidth = .8; context.stroke(); links++;
      }
    }
  }
  points.forEach(({ x, y, particle }, index) => {
    const edge = Math.min(1, x / 40, (width - x) / 40, y / 40, (height - y) / 40);
    const alpha = (.42 + Math.sin(time * .7 + particle.phase) * .16) * strength * Math.max(0, edge);
    context.fillStyle = color(index % 3 ? rgb : alternate, alpha);
    context.beginPath(); context.arc(x, y, particle.radius, 0, Math.PI * 2); context.fill();
    if (index % 5 === 0) {
      context.beginPath(); context.arc(x, y, particle.radius * 3.5, 0, Math.PI * 2); context.fillStyle = color(rgb, alpha * .1); context.fill();
      if (options.preset === 'flow') {
        context.beginPath(); context.moveTo(x - 18, y + 7); context.lineTo(x, y); context.strokeStyle = color(rgb, alpha * .28); context.lineWidth = .8; context.stroke();
      }
    }
  });
}

export function startBackground(canvas: HTMLCanvasElement, options: BackgroundOptions) {
  const context = canvas.getContext('2d');
  if (!context) { canvas.dataset.animation = 'unavailable'; return () => {}; }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 1, height = 1, ratio = 1, frame = 0, last = 0, time = 2.4, disposed = false;
  let quality = backgroundQuality(1, 1, 1, options.level), particles = backgroundParticles(quality.particleCount);
  const canAnimate = () => options.preset !== 'none' && options.motion && options.level !== 'minimal' && document.documentElement?.dataset.motion !== 'off' && document.documentElement?.dataset.motionLevel !== 'minimal' && !media.matches && !document.hidden;
  const paint = () => {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawBackground(context, width, height, time, options, particles);
  };
  const tick = (now: number) => {
    frame = 0;
    if (disposed || !canAnimate()) return;
    if (!last || now - last >= 1000 / quality.fps) {
      if (last) time += Math.min(.1, (now - last) / 1000);
      last = now; paint();
    }
    frame = requestAnimationFrame(tick);
  };
  const synchronize = () => {
    if (disposed) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0; last = 0;
    canvas.dataset.animation = canAnimate() ? 'running' : 'still';
    paint();
    if (canAnimate()) frame = requestAnimationFrame(tick);
  };
  const resize = () => {
    if (disposed) return;
    const box = canvas.getBoundingClientRect(); width = Math.max(1, box.width); height = Math.max(1, box.height);
    quality = backgroundQuality(width, height, window.devicePixelRatio, options.level); ratio = quality.pixelRatio;
    particles = backgroundParticles(quality.particleCount);
    canvas.width = Math.max(1, Math.floor(width * ratio)); canvas.height = Math.max(1, Math.floor(height * ratio));
    synchronize();
  };
  const observer = new ResizeObserver(resize); observer.observe(canvas);
  const appearanceObserver = document.documentElement ? new MutationObserver(synchronize) : undefined;
  appearanceObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level'] });
  media.addEventListener('change', synchronize); document.addEventListener('visibilitychange', synchronize);
  resize();
  return () => {
    disposed = true; if (frame) cancelAnimationFrame(frame); frame = 0;
    observer.disconnect(); appearanceObserver?.disconnect(); media.removeEventListener('change', synchronize); document.removeEventListener('visibilitychange', synchronize);
    canvas.dataset.animation = 'stopped';
  };
}
