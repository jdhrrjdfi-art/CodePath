import { motionTiming } from './motion-presets';
import { codeSamples, mono } from './startup-code';

// Each contour follows the centre line of a letter at radius r. Connecting
// corresponding points makes the front, rounded rim and side walls one mesh.
type Point = [number, number, number, number];
function contours(r: number) {
  const pi = Math.PI;
  const arc = (x: number, y: number, radius: number, start: number, end: number, inside = false): Point[] => {
    const steps = Math.ceil(Math.abs(end - start) * (radius > 50 ? 20 : 10));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = start + (end - start) * i / steps;
      const dx = Math.cos(a), dy = Math.sin(a);
      return [x + dx * radius, y + dy * radius, inside ? -dx : dx, inside ? -dy : dy];
    });
  };
  const c = [
    ...arc(205, 50, r, .5*pi, -.5*pi),
    ...arc(135, 140, 90+r, -.5*pi, -1.5*pi),
    ...arc(205, 230, r, .5*pi, -.5*pi),
    ...arc(135, 140, 90-r, .5*pi, 1.5*pi, true),
  ];
  const outer: Point[] = [
    ...arc(265, 50, r, pi, 1.5*pi),
    ...arc(345, 140, 90+r, -.5*pi, .5*pi),
    [265+r, 230+r, 0, 1], [265+r, 230+r, 1, 0],
    ...arc(265, 300, r, 0, pi),
  ];
  const inner: Point[] = [
    [265+r, 50+r, 0, 1], ...arc(345, 140, 90-r, -.5*pi, .5*pi, true),
    [265+r, 230-r, 0, -1], [265+r, 230-r, 1, 0], [265+r, 50+r, 1, 0],
  ];
  return [c, outer, inner];
}

function makeMesh() {
  const vertices: number[] = [];
  // radius, depth, angle of surface normal
  const rings = [[0,17,0], [23,17,0], [25,16.6,.46], [27,15,1.05],
    [27.5,13,Math.PI/2], [27.5,-13,Math.PI/2], [26,-16,2.3], [23,-17,Math.PI]];
  // Unwrap each wall along its own perimeter. Duplicate the first vertex at
  // the seam so interpolation never runs backwards through a whole line.
  const distances = contours(27.5).map((loop, index) => {
    const lengths = [0];
    for (const [i, [x,y]] of loop.entries()) {
      const [nx,ny] = loop[(i+1) % loop.length];
      lengths.push(lengths[i] + Math.hypot(x-nx, y-ny));
    }
    const perimeter = lengths[loop.length];
    const repeats = Math.max(1, Math.round(perimeter/480));
    return lengths.map(length => (index === 1 ? 1 : -1) * repeats * length / perimeter);
  });
  let previous: number[][][] = [];
  for (const [r, z, angle] of rings) {
    const side = Math.sin(angle);
    const next = contours(r).map((loop, index) => [...loop, loop[0]].map(([x,y,nx,ny], i) =>
      [x-240, y-175, z, nx*side, ny*side, Math.cos(angle), index === 0 ? 0 : 1, distances[index][i]]));
    previous.forEach((loop, k) => {
      const other = next[k];
      for (let i = 0; i < loop.length-1; i++) {
        const j = i+1;
        vertices.push(...loop[i], ...loop[j], ...other[i], ...other[i], ...loop[j], ...other[j]);
      }
    });
    previous = next;
  }
  return new Float32Array(vertices);
}

const atlasRows = 22;
const vertexSource = `
attribute vec3 position, normal;
attribute float letter, along;
uniform vec2 turn;
varying vec3 n;
varying vec2 uv, wall;
varying float p, bevel;
vec3 rotate(vec3 v) {
  vec2 c = cos(turn), s = sin(turn);
  v.yz = mat2(c.x,s.x,-s.x,c.x)*v.yz;
  v.xz = mat2(c.y,-s.y,s.y,c.y)*v.xz;
  return v;
}
void main() {
  vec3 pos = rotate(position);
  gl_Position = vec4(pos.x/240., -pos.y/175., -pos.z/320., 1.-pos.z/1150.);
  n = rotate(normal);
  uv = (position.xy+vec2(240.,175.))/vec2(512.,256.);
  wall = vec2(along, (position.z / 26. + .5 + letter*8.) / ${atlasRows}.);
  p = letter;
  bevel = normal.z;
}`;

const fragmentSource = `
precision highp float;
uniform sampler2D lines;
uniform vec3 accent, pigment, foreground;
uniform float scroll, light;
varying vec3 n;
varying vec2 uv, wall;
varying float p, bevel;
void main() {
  vec3 N = normalize(n);
  vec3 tint = mix(foreground,pigment,p);
  vec3 ink = mix(foreground,accent,p);
  vec3 reflection = reflect(normalize(vec3((uv-vec2(.5,.65))*.35,-1.)), N);
  float strip = reflection.y + reflection.x*.52;
  float shine = exp(-24.*abs(strip+.38))+.42*exp(-10.*abs(strip-.43));
  float diffuse = max(0.,dot(N,normalize(vec3(-.5,-.7,.55))));
  float edge = 1.-smoothstep(.83,.997,bevel);
  vec3 metal = tint*(.13+.55*diffuse+.19*reflection.x+.12*cos(strip*9.));
  metal += (.25+.65*shine)*pow(1.-abs(N.z),3.) + vec3(shine*.6);
  float text = texture2D(lines,vec2(uv.x,uv.y+scroll)).a;
  float band = smoothstep(-.3,.7,uv.x-uv.y*.66+reflection.x*.5);
  vec3 face = tint*(.20+.20*band+.07*diffuse) + vec3(.12*shine);
  if (light<.5) ink = mix(ink,vec3(1.),.08);
  if (light>.5) {
    face = mix(vec3(.98),tint,.23+.34*band) + vec3(.10*shine);
    ink *= .84;
  }
  vec3 color = mix(face,ink,text);
  // One row around the depth of the extrusion. Keep the bevel reflective.
  float sideText = texture2D(lines,wall+vec2(scroll*.5,0.)).a;
  float side = 1.-smoothstep(.025,.32,abs(bevel));
  vec3 engraved = mix(face*.80+metal*.14, ink, min(1.,sideText*1.55));
  gl_FragColor = vec4(mix(color,mix(metal,engraved,side),edge),1.);
}`;

// A power-of-two repeating atlas gives linear subpixel scrolling even at
// small sizes. Only the texture coordinate changes on subsequent frames.
function codeAtlas() {
  const sheet = document.createElement('canvas');
  sheet.width = 2048;
  sheet.height = 1024;
  const ctx = sheet.getContext('2d')!;
  const code = codeSamples.flat().join(' ').replace(/\s+/g, ' ');
  ctx.font = '600 38px ' + mono;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < atlasRows; i++) {
    ctx.globalAlpha = .76 + (i * 3 % 5) * .06;
    ctx.fillText(code.slice(i*53, i*53+132), -(i%3)*110, (i+.74)*sheet.height/atlasRows);
  }
  return sheet;
}

function renderer(gl: WebGLRenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  const vertices = makeMesh();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  for (const [name, count, offset] of [['position',3,0], ['normal',3,3], ['letter',1,6], ['along',1,7]] as const) {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, count, gl.FLOAT, false, 32, offset*4);
  }
  gl.enable(gl.DEPTH_TEST);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, codeAtlas());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  const turn = gl.getUniformLocation(program, 'turn');
  const scroll = gl.getUniformLocation(program, 'scroll');
  const accent = gl.getUniformLocation(program, 'accent');
  const pigment = gl.getUniformLocation(program, 'pigment');
  const foreground = gl.getUniformLocation(program, 'foreground');
  function setColor(location: WebGLUniformLocation | null, hex: string) {
    const rgb = parseInt(hex.slice(1), 16);
    gl.uniform3f(location, (rgb >> 16 & 255)/255, (rgb >> 8 & 255)/255, (rgb & 255)/255);
  }
  const light = gl.getUniformLocation(program, 'light');
  return {
    palette(root: HTMLElement) {
      const color = root.style.getPropertyValue('--accent').trim() || '#c1ed99';
      setColor(accent, color);
      setColor(pigment, root.style.getPropertyValue('--accent-original').trim() || color);
      setColor(foreground, root.style.getPropertyValue('--text').trim() || '#eff4ee');
      gl.uniform1f(light, Number(root.dataset.theme === 'light'));
    },
    draw(x: number, y: number, offset: number) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(turn, x, y);
      gl.uniform1f(scroll, offset);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 8);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  };
}

export function mountWelcomeMark(canvas: HTMLCanvasElement) {
  // Keep the inline SVG when hardware acceleration is unavailable.
  const gl = canvas.getContext('webgl', { alpha:true, antialias:true, powerPreference:'low-power' });
  if (!gl) return;
  let view = renderer(gl);
  if (!view) return;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const limit = Math.PI / 4, swing = .38;
  const clamp = (angle: number) => Math.max(-limit, Math.min(limit, angle));
  const restPitch = -.13;
  let pitch = restPitch, yaw = 0, quiet = 0;
  let hover: { pitch: number; yaw: number } | undefined;
  let drag: {
    id: number; x: number; y: number; width: number; height: number;
    pitch: number; yaw: number;
  } | undefined;
  let frame = 0, last = 0, offset = 0, beat = 310, enabled = false;

  // Render the outgoing theme from the same angles and texture offset.
  // The actual canvas is always painted last, in the user's selected theme.
  const mirrors = new Map<HTMLElement, CanvasRenderingContext2D>();
  function mirror(event: Event) {
    const {host, target} = (event as CustomEvent<{host: HTMLElement; target: HTMLCanvasElement}>).detail;
    const ctx = target.getContext('2d');
    if (!ctx || !view) return;
    mirrors.set(host, ctx);
    paintMirror(host, ctx);
    paintSnapshot();
  }
  function paintMirror(host: HTMLElement, ctx: CanvasRenderingContext2D) {
    if (!view) return;
    view.palette(host);
    view.draw(pitch, yaw, offset);
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(canvas, 0, 0);
  }

  function tick(time: number) {
    frame = 0;
    if (!view || document.hidden) return;
    if (enabled) {
      const dt = last ? Math.max(0, Math.min(64, time-last)) : 0;
      // The welcome page is already mounted behind the intro. Count idle time
      // only while the mark is available, and never turn under a held pointer.
      if (!drag && !canvas.closest('[inert]')) {
        quiet += dt;
        if (hover && quiet >= 3000) settle();
        // First level the mark, then ease into a swing about its front face.
        const t = Math.max(0, quiet/beat - 2);
        const phase = (t - 1 + Math.exp(-t)) / 5.6;
        const ease = 1 - Math.exp(-dt / (beat * .36));
        pitch += ((hover?.pitch ?? restPitch) - pitch) * ease;
        yaw += ((hover?.yaw ?? swing * Math.sin(phase)) - yaw) * ease;
      }
      offset = (offset + dt / (beat*39)) % 1;
      last = time;
      frame = requestAnimationFrame(tick);
    }
    if (!mirrors.size && canvas.closest('main.setup-main[inert]')) return;
    if (mirrors.size) {
      for (const [host, ctx] of mirrors) {
        if (!host.isConnected) mirrors.delete(host);
        else if (host.style.visibility !== 'hidden') paintMirror(host, ctx);
      }
      view.palette(root);
    }
    view.draw(pitch, yaw, offset);
    if (!canvas.hasAttribute('data-ready')) canvas.dataset.ready = 'true';
  }

  function settle() {
    hover = undefined;
    quiet = 0;
  }
  function follow(event: PointerEvent) {
    if (!enabled || drag || event.buttons || event.pointerType === 'touch' || !event.isPrimary) return;
    hover = {
      pitch: clamp(restPitch + (.5 - event.clientY / innerHeight) * .42),
      yaw: clamp((event.clientX / innerWidth - .5) * .78),
    };
    quiet = 0;
  }
  function grab(event: PointerEvent) {
    if (!enabled || drag || event.shiftKey || !event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      width: canvas.clientWidth, height: canvas.clientHeight,
      pitch, yaw,
    };
    canvas.dataset.dragging = 'true';
  }
  function turn(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const dx = 2*limit * (event.clientX-drag.x) / drag.width;
    yaw = clamp(drag.yaw + dx);
    if (event.pointerType !== 'touch') {
      pitch = clamp(drag.pitch - 2*limit * (event.clientY-drag.y) / drag.height);
    }
  }
  function release() {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    delete canvas.dataset.dragging;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    settle();
  }
  function endDrag(event: PointerEvent) {
    if (drag?.id === event.pointerId) release();
  }
  function refresh() {
    cancelAnimationFrame(frame);
    const wasEnabled = enabled;
    const { motion, motionLevel, motionSpeed, motionStyle } = root.dataset;
    const timing = motionTiming(motionLevel, motionStyle, motionSpeed);
    beat = Math.min(310, Math.max(150, timing.duration));
    enabled = motion === 'on' && !timing.minimal && !reduce.matches;
    if (!enabled || document.hidden) release();
    if (!enabled) { pitch = restPitch; yaw = 0; }
    if (!wasEnabled || !enabled || document.hidden) { settle(); last = 0; }
    view?.palette(root);
    frame = requestAnimationFrame(tick);
  }
  function paintSnapshot() {
    view?.palette(root);
    view?.draw(pitch, yaw, offset);
  }
  function lost(event: Event) {
    event.preventDefault();
    cancelAnimationFrame(frame);
    release();
    view = undefined;
    delete canvas.dataset.ready;
  }
  function restore() {
    view = renderer(gl!);
    refresh();
  }
  const size = new ResizeObserver(([{contentRect: box}]) => {
    const ratio = Math.min(2, Math.max(1.5, devicePixelRatio), 1200 / box.width);
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    refresh();
  });
  size.observe(canvas.parentElement!);
  const appearance = new MutationObserver(refresh);
  appearance.observe(root, { attributes:true, attributeFilter:[
    'data-motion','data-motion-level','data-motion-speed','data-motion-style','data-theme','data-accent','data-custom-accent',
  ] });
  const events = new AbortController();
  const { signal } = events;
  canvas.addEventListener('palettemirror', mirror, { signal });
  canvas.addEventListener('palettecapture', paintSnapshot, { signal });
  canvas.addEventListener('webglcontextlost', lost, { signal });
  canvas.addEventListener('webglcontextrestored', restore, { signal });
  canvas.addEventListener('pointerdown', grab, { signal });
  canvas.addEventListener('pointermove', turn, { signal });
  canvas.addEventListener('pointerup', endDrag, { signal });
  canvas.addEventListener('pointercancel', endDrag, { signal });
  canvas.addEventListener('lostpointercapture', endDrag, { signal });
  window.addEventListener('pointermove', follow, { signal, passive:true });
  root.addEventListener('pointerleave', settle, { signal });
  window.addEventListener('blur', release, { signal });
  document.addEventListener('visibilitychange', refresh, { signal });
  reduce.addEventListener('change', refresh, { signal });
  return () => {
    mirrors.clear();
    events.abort();
    release();
    cancelAnimationFrame(frame);
    appearance.disconnect();
    size.disconnect();
    view?.dispose();
  };
}
