// The camera starts on the first line, inside the curved right side of the P.
// Code samples are authored here, never read from a learner's editor.
const firstLine = 'print("Hello, World!")';
export const mono = '"Cascadia Code", Consolas, monospace';
export const codeSamples = [
  ['name = "Ada"', 'print("Hello,", name)'],
  ['a, b = 0, 1', 'for i in range(10):', '    a, b = b, a + b', 'print(a)'],
  ['def square(x):', '    return x * x', '', 'values = [1, 2, 3, 5]', 'print(list(map(square, values)))'],
  ['from math import hypot', '', 'def distance(a, b):', '    dx = a.x - b.x', '    dy = a.y - b.y', '    return hypot(dx, dy)'],
  ['def walk(tree):', '    if tree is None:', '        return', '    yield from walk(tree.left)', '    yield tree.value', '    yield from walk(tree.right)'],
  ['from functools import cache', '', '@cache', 'def fib(n: int) -> int:', '    if n < 2:', '        return n', '    return fib(n-1) + fib(n-2)'],
  ['def route(graph, start):', '    queue = deque([start])', '    seen = {start}', '    while queue:', '        node = queue.popleft()', '        yield node', '        for v in graph[node]:', '            if v not in seen:', '                queue.append(v)', '                seen.add(v)'],
  ['class Vector:', '    def __init__(self, x, y):', '        self.x, self.y = x, y', '', '    def __add__(self, other):', '        x = self.x + other.x', '        y = self.y + other.y', '        return Vector(x, y)'],
  ['async def pipeline(stream):', '    async for item in stream:', '        data = await parse(item)', '        if data.is_valid():', '            yield data', '', 'async def run(stream):', '    items = pipeline(stream)', '    async for item in items:', '        await store(item)'],
  ['def search(items, target):', '    lo, hi = 0, len(items)', '    while lo < hi:', '        mid = (lo + hi) // 2', '        if items[mid] < target:', '            lo = mid + 1', '        else:', '            hi = mid', '    return lo'],
  ['from dataclasses import dataclass', '', '@dataclass(frozen=True)', 'class Point:', '    x: float', '    y: float', '', '    def offset(self, dx, dy):', '        return Point(self.x + dx,', '                     self.y + dy)'],
  ['def normalize(values):', '    total = sum(values)', '    if not total:', '        return []', '    return [x / total', '            for x in values]', '', 'weights = normalize([2, 3, 5])'],
  ['def merge(left, right):', '    while left and right:', '        if left[0] < right[0]:', '            yield left.popleft()', '        else:', '            yield right.popleft()', '    yield from left', '    yield from right'],
];

function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

export function drawCodeLine(ctx: CanvasRenderingContext2D, code: string, number: number, y: number, size: number) {
  const cell = ctx.measureText('0').width;
  ctx.fillStyle = '#657371';
  ctx.fillText(String(number).padStart(2), 0, y);
  let x = cell * 4;
  for (const token of code.match(/"[^"]*"?|\w+|\s+|./g) ?? []) {
    ctx.fillStyle = token.startsWith('"') ? '#c1ed99'
      : /^(def|while|class|return|for|import|from|in|if|else|not|is|yield|async|await)$/.test(token) ? '#c2abf9'
      : /^\d/.test(token) ? '#f4c992'
      : /^(print|int|float|len|range|sum|hypot|list|map|deque)$/.test(token) ? '#89d6f6'
      : /^[\w]/.test(token) ? '#dae6e9' : '#94abae';
    ctx.fillText(token, x, y);
    x += cell * token.length;
  }
  return x + size * .09;
}

// Rasterize each snippet once. Each frame only scales the visible strips.
const size = 24, stride = 36, column = 600, indent = 181;
function raster(lines: string[]) {
  const sheet = document.createElement('canvas');
  sheet.width = column; sheet.height = lines.length * stride;
  const ctx = sheet.getContext('2d')!;
  ctx.font = size + 'px ' + mono;
  ctx.textBaseline = 'middle';
  lines.forEach((code, i) => drawCodeLine(ctx, code, i + 1, (i + .5) * stride, size));
  return sheet;
}

// Filter small text before the retreat, otherwise individual pixels flash as
// the camera crosses the gaps between strokes.
function minify(source: HTMLCanvasElement) {
  const level = document.createElement('canvas');
  level.width = source.width / 2; level.height = source.height / 2;
  const pen = level.getContext('2d')!;
  pen.drawImage(source, 0, 0, level.width, level.height);
  return level;
}

function codeField() {
  const sheets = codeSamples.map(lines => {
    const original = raster(lines);
    const half = minify(original);
    return [original, half, minify(half)];
  });
  const blocks: { levels: HTMLCanvasElement[]; x: number; y: number; delay: number; depth: number }[] = [];
  // Extend each column in both directions from the central baseline.
  for (let col = -15; col <= 11; col++) {
    for (const side of [-1, 1]) {
      let offset = col === 0 ? stride * 1.12 : (side > 0 ? 1 : -1) * (Math.sin(col * 8) * 116);
      for (let i = 0; i < 18; i++) {
        const sequence = (col + 12) * 5 + col * col * 3 + (side + 1) * 2;
        const index = col === 0 && i < 2 ? 2*i + (side > 0 ? 1 : 0)
          : 4 + (sequence + i * (col % 2 === 0 ? 5 : 7) + Math.floor(i / 4)) % (sheets.length - 4);
        const levels = sheets[index], sheet = levels[0];
        const x = col * column - indent;
        const y = side > 0 ? offset : -offset - sheet.height;
        const depth = col === 0 ? 0 : Math.sin(col * 9 + i * 17 + side) * .16;
        const delay = col === 0 ? .15 + Math.log2(i+1) * .074 + (side > 0 ? .017 : 0)
          : .223 + .048 * Math.log2(1 + Math.abs(col)) + .034 * Math.log2(i+1) + .012 * side + depth * .14;
        blocks.push({ levels, x, y, depth, delay: Math.min(.405, delay) });
        offset += sheet.height + stride * 1.25;
      }
    }
  }
  return blocks;
}

// Round-capped CP monogram, using the same 56-unit coordinate space as Logo.
const pOutline = 'M27.25 46V21a2.75 2.75 0 0 1 2.75-2.75H38a11.75 11.75 0 0 1 0 23.5H32.75V46a2.75 2.75 0 0 1-5.5 0Z'
  + 'M32.75 23.75H38a6.25 6.25 0 0 1 0 12.5H32.75Z';
const startX = 47, startY = 30;
const background = '#090d10';

// Same red cap as the header emblem, shaded for the larger opening mark.
function drawWinterCap(ctx: CanvasRenderingContext2D) {
  const cloth = ctx.createLinearGradient(9, 11, 23, 19);
  cloth.addColorStop(0, '#ff7880');
  cloth.addColorStop(.55, '#eb304c');
  cloth.addColorStop(1, '#9c1431');
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.moveTo(8, 19);
  ctx.bezierCurveTo(9, 11, 15, 6, 22, 7);
  ctx.quadraticCurveTo(25, 7.6, 26, 13);
  ctx.bezierCurveTo(21, 12.4, 18, 15, 18, 19);
  ctx.fill();
  const trim = ctx.createLinearGradient(0, 16, 0, 21);
  trim.addColorStop(0, '#fff');
  trim.addColorStop(1, '#d7e6f4');
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.roundRect(6, 16.5, 16, 4.8, 2.4);
  ctx.fill();
  const pom = ctx.createRadialGradient(25.8, 12, .1, 26.5, 13, 3.1);
  pom.addColorStop(0, '#fff');
  pom.addColorStop(1, '#d0e3f5');
  ctx.fillStyle = pom;
  ctx.beginPath();
  ctx.arc(26.5, 13, 3, 0, Math.PI*2);
  ctx.fill();
}

export function startCodeIntro(canvas: HTMLCanvasElement, duration: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const blocks = codeField();
  const letterC = new Path2D('M24 21h-7a9 9 0 0 0 0 18h7');
  const outsideP = new Path2D(pOutline);
  outsideP.rect(-500, -500, 1000, 1000);
  const letterP = new Path2D(pOutline);
  const root = document.documentElement;
  const accent = getComputedStyle(root).getPropertyValue('--accent').trim();
  const start = performance.now();
  let frame = 0, width = 0, height = 0, ratio = 1;
  let shade: CanvasGradient;
  const draw = (now: number) => {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = canvas.clientWidth; height = canvas.clientHeight;
      if (!width || !height) return;
      ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3200000 / (width * height)));
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      shade = ctx.createRadialGradient(width/2, height/2, 0, width/2, height/2, Math.hypot(width,height)*.55);
      shade.addColorStop(0, 'rgba(9,13,16,0)');
      shade.addColorStop(.48, 'rgba(9,13,16,.14)');
      shade.addColorStop(1, 'rgba(9,13,16,.68)');
    }
    const t = Math.min(1, Math.max(0,(now-start)/duration));
    const stage = t < .15 ? 'line' : t < .49 ? 'field' : t < .66 ? 'mask' : 'mark';
    if (stage !== canvas.dataset.stage) canvas.dataset.stage = stage;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    const initial = Math.min(width / 18, height / 7, 76);
    const unit = Math.min(width * .008, height * .008, 6.2);
    const retreat = Math.pow(smooth((t-.054)/.71), 1.17);
    const scale = initial / size * Math.pow(unit * .008 / (initial / size), retreat);
    const zoom = scale / .008;
    const centerX = width/2, centerY = height/2 - Math.min(height*.055, 46) * smooth((t-.6)/.16);
    const focusX = startX - 8.5*smooth((t-.46)/.135) - 11*smooth((t-.59)/.17);
    const focusY = startY + 3.5*smooth((t-.46)/.135);

    if (t < .68) {
      ctx.save();
      ctx.translate(centerX + (startX-focusX)*zoom, centerY + (startY-focusY)*zoom);
      ctx.scale(scale,scale);
      for (const block of blocks) {
        const {levels, x, y, depth, delay} = block;
        if (t <= delay) continue;
        const reveal = smooth((t-delay)/.082);
        const arrival = 1 - reveal;
        const px = x + (x+indent)*arrival*.22 + depth*column*.22*(1-retreat);
        const sheet = levels[0];
        const py = y + (y+sheet.height/2)*arrival*.19;
        const left = (startX-focusX)*zoom+centerX+px*scale;
        const top = (startY-focusY)*zoom+centerY+py*scale;
        if (left>width || left+sheet.width*scale<0 || top>height || top+sheet.height*scale<0) continue;
        ctx.globalAlpha = reveal * (.84 + depth);
        const image = levels[scale*ratio < .24 ? 2 : scale*ratio < .55 ? 1 : 0];
        const h = Math.ceil(sheet.height / stride*reveal)*stride;
        const cut = y < 0 ? sheet.height-h : 0;
        const factor = image.width/sheet.width;
        ctx.drawImage(image, 0, cut*factor, image.width, h*factor, px, py+cut, sheet.width, h);
      }
      ctx.globalAlpha = 1;
      ctx.translate(-indent,0);
      ctx.font = size+'px '+mono;
      ctx.textBaseline = 'middle';
      const count = Math.min(firstLine.length, Math.floor(Math.max(0,t-.012)*196));
      const cursor = drawCodeLine(ctx, firstLine.slice(0,count), 1, 0, size);
      if (t<.21) {
        ctx.fillStyle = '#c1ed99';
        ctx.fillRect(cursor,-size*.57,1.35,size*1.14);
      }
      ctx.restore();
      ctx.fillStyle = shade;
      ctx.fillRect(0,0,width,height);
    }

    if (t > .46) {
      ctx.save();
      ctx.translate(centerX,centerY);
      ctx.scale(zoom,zoom);
      ctx.translate(-focusX,-focusY);
      ctx.globalAlpha = smooth((t-.46)/.098);
      ctx.fillStyle = background;
      ctx.fill(outsideP,'evenodd');
      // Hold the code texture inside P while the rest of the screen falls away.
      ctx.globalAlpha = .16*smooth((t-.486)/.07) + .84*smooth((t-.563)/.109);
      ctx.fillStyle = accent;
      ctx.fill(letterP,'evenodd');
      ctx.globalAlpha = smooth((t-.619)/.091);
      ctx.strokeStyle = '#f3f6f5';
      ctx.lineWidth = 5.5;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke(letterC);
      if (t > .681) {
        const settle = smooth((t-.681)/.084);
        ctx.globalAlpha = settle;
        ctx.translate(0, -3*(1-settle));
        drawWinterCap(ctx);
      }
      ctx.restore();
    }
    if (t < .77) frame = requestAnimationFrame(draw);
  };
  draw(start);
  canvas.dataset.ready = 'true';
  const resize = () => { cancelAnimationFrame(frame); draw(performance.now()); };
  window.addEventListener('resize',resize);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize',resize);
    delete canvas.dataset.ready;
  };
}
