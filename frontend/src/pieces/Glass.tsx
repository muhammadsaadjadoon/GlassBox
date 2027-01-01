import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A prediction as a stack of glass plates. Each plate is one feature and its thickness is how much it moved the answer.
 * Ruby plates raise the answer, blue ones lower it. With `open` at 0 the stack is a closed black block, at 1 it is clear.
 * Light is followed through every plate, so the floor shows the colours that come out at the bottom.
 */
export interface Plate { name: string; value: string; push: number; note: string }
interface Props { plates: Plate[]; open?: number; dark?: boolean; turn?: number; tilt?: number; zoom?: number; shift?: [number, number]; labels?: boolean; label: string; children?: ReactNode }

const MOST = 8
const VERT = '#version 300 es\nin vec2 p; out vec2 uv; void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }'
const SCENE = `#version 300 es
precision highp float;
uniform vec2 res, shift, jit; uniform float frame, open, turn, tilt, dist, dark, mid; uniform int count; uniform vec4 plate[${MOST}]; // centre y, half height, side, strength
uniform vec3 page; in vec2 uv; out vec4 color;
const vec2 HALF = vec2(1., .70);
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Where does a ray enter and leave a box? n is the face it enters through.
vec2 box(vec3 ro, vec3 rd, vec3 h, out vec3 n, out vec3 m) {
  vec3 k = 1. / rd, a = k * ro, b = abs(k) * h, t1 = -a - b, t2 = -a + b;
  float near = max(max(t1.x, t1.y), t1.z), far = min(min(t2.x, t2.y), t2.z);
  n = -sign(rd) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz); m = sign(rd) * step(t2.xyz, t2.yzx) * step(t2.xyz, t2.zxy);
  return near > far || far < 0. ? vec2(1e9) : vec2(near, far);
}
vec3 tint(int i) {
  vec3 ruby = vec3(.16, 2.9, 1.95), blue = vec3(2.7, .62, .12), c = plate[i].z > 0. ? ruby : blue;
  return mix(vec3(7.5), c * (.75 + .55 * plate[i].w), smoothstep(.05, .75, open));
}
vec3 studio(vec3 d) {
  float up = d.y * .5 + .5;
  vec3 c = mix(mix(vec3(.50, .49, .48), vec3(.10, .10, .11), dark), mix(vec3(.96, .96, .95), vec3(.24, .25, .27), dark), smoothstep(.2, .85, up));
  vec2 q = vec2(atan(d.x, d.z), d.y);
  float a = smoothstep(.34, .28, abs(q.x - 1.05)) * smoothstep(.62, .55, abs(q.y - .32)), b = smoothstep(.13, .09, abs(q.x + 1.25)) * smoothstep(.75, .68, abs(q.y - .2)), t = smoothstep(.86, .93, d.y);
  return c + mix(1., .85, dark) * (a * 1.5 + b * 1.2 + t * .7);
}
// What is left of the light after all plates on its way.
vec3 through(vec3 ro, vec3 rd) {
  vec3 left = vec3(1.), n, m;
  for (int i = 0; i < count; i++) { vec2 t = box(ro - vec3(0., plate[i].x, 0.), rd, vec3(HALF.x, plate[i].y, HALF.y), n, m); if (t.x < 1e8) left *= exp(-tint(i) * max(0., t.y - max(t.x, 0.)) * .95) * .93; }
  return left;
}
vec3 ground(vec3 p) {
  vec2 s = vec2(hash(vec3(gl_FragCoord.xy, frame)), hash(vec3(gl_FragCoord.yx, frame + 17.))) - .5;
  vec3 sun = normalize(vec3(-.62 + s.x * .24, 1.05, .42 + s.y * .24));
  vec3 light = through(p + vec3(0., .001, 0.), sun);
  float amb = 1. - .30 * exp(-max(0., length(max(abs(p.xz) - HALF, 0.))) * 3.6) * (count > 0 ? 1. : 0.);
  vec3 c = page * mix(vec3(1.), light, mix(.70, .9, dark)) * amb;
  c += dark * light * vec3(.52, .50, .54) * exp(-dot(p.xz, p.xz) * .22) * (1. - step(.999, light.g)) * smoothstep(.2, .9, open);
  return mix(c, page, smoothstep(2.4, 5.2, length(p.xz)));
}
void main() {
  vec2 q = (gl_FragCoord.xy + jit - .5 * res) / res.y - shift;
  float ct = cos(turn), st = sin(turn), cp = cos(tilt), sp = sin(tilt);
  vec3 eye = vec3(st * cp, sp, ct * cp) * dist, f = -vec3(st * cp, sp, ct * cp), r = vec3(ct, 0., -st), u = cross(r, f);
  eye.y += mid; vec3 ro = eye, rd = normalize(f * 3.1 + r * q.x + u * q.y), col = vec3(0.), pass = vec3(1.);
  for (int hop = 0; hop < 11; hop++) {
    float best = 1e8; int hit = -1; vec3 n, m, bn;
    for (int i = 0; i < count; i++) { vec2 t = box(ro - vec3(0., plate[i].x, 0.), rd, vec3(HALF.x, plate[i].y, HALF.y), n, m); if (t.x > 1e-4 && t.x < best) { best = t.x; hit = i; bn = n; } }
    float fl = rd.y < -1e-4 ? -ro.y / rd.y : 1e8;
    if (hit < 0 || fl < best) { col += pass * (fl < 1e7 ? ground(ro + rd * fl) : page); pass = vec3(0.); break; }
    vec3 p = ro + rd * best, c = vec3(0., plate[hit].x, 0.), h = vec3(HALF.x, plate[hit].y, HALF.y), e = h - abs(p - c);
    // Polished edges: close to an edge the surface leans over and catches the light.
    vec3 lean = normalize(bn + sign(p - c) * smoothstep(.020, 0., e) * .9 * (1. - abs(bn)));
    float fres = .04 + .96 * pow(1. - max(0., dot(-rd, bn)), 5.);
    col += pass * studio(reflect(rd, lean)) * min(1., fres + .22 * (1. - dot(lean, bn)) * 2.);
    pass *= 1. - fres;
    vec3 a = tint(hit), glow = exp(-a * .5), d = refract(rd, lean, 1. / 1.42);
    col += pass * glow * mix(.0, mix(.20, .66, dark), smoothstep(.1, .8, open)) * (abs(bn.y) < .5 ? 1. : mix(.12, .30, dark));
    vec3 at = p + d * 2e-4;
    for (int k = 0; k < 2; k++) {
      vec2 t = box(at - c, d, h, n, m);
      at += d * t.y; pass *= exp(-a * t.y * .95);
      vec3 o = refract(d, -m, 1.42);
      if (dot(o, o) > .5) { d = o; break; }
      d = reflect(d, -m); at += d * 2e-4;
      if (k == 1) { d = rd; }
    }
    ro = at + d * 2e-4; rd = normalize(d);
    if (max(pass.r, max(pass.g, pass.b)) < .01) break;
  }
  color = vec4(min(col, vec3(1.6)), 1.);
}`
const SHOW = '#version 300 es\nprecision highp float; uniform sampler2D pic; in vec2 uv; out vec4 color; void main() { vec3 c = texture(pic, uv).rgb; c = mix(c, 1. - exp(-c * 1.9), smoothstep(.86, 1.5, max(c.r, max(c.g, c.b)))); color = vec4(c, 1.); }'

/** Centre and half height of each plate. Thicker means stronger. */
function layout(plates: Plate[], open: number): [number, number][] {
  const top = Math.max(...plates.map((p) => Math.abs(p.push)), 1e-9), n = plates.length, gap = 0.012 + open * Math.min(0.17, 1.05 / Math.max(n, 1))
  let y = 0.02 + open * 0.10
  return [...plates].reverse().map((p) => { const h = 0.022 + 0.125 * (Math.abs(p.push) / top); const c = y + h; y = c + h + gap; return [c, h] as [number, number] }).reverse()
}

export default function Glass({ plates, open = 1, dark = false, turn = 0.62, tilt = 0.36, zoom = 1, shift = [0, 0], labels = false, label, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), tags = useRef<(HTMLDivElement | null)[]>([])
  const shown = plates.slice(0, MOST)
  const live = useRef({ plates: shown, open, turn, tilt, zoom, shift })
  const wake = useRef<() => void>(() => undefined)
  const [works, setWorks] = useState(true)
  useEffect(() => { live.current = { plates: shown, open, turn, tilt, zoom, shift }; wake.current() })
  useEffect(() => {
    const el = canvas.current, gl = el?.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false })
    if (!el || !gl) { setWorks(false); return }
    const soft = gl.getExtension('EXT_color_buffer_float') !== null
    const build = (fs: string) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h) } gl.linkProgram(p); return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null }
    const scene = build(SCENE), show = build(SHOW)
    if (!scene || !show) { setWorks(false); return }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0)
    for (const p of [scene, show]) gl.bindAttribLocation(p, 0, 'p')
    gl.linkProgram(scene); gl.linkProgram(show); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const at = (n: string) => gl.getUniformLocation(scene, n), pic = gl.createTexture(), buf = gl.createFramebuffer()
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const page = dark ? [0.071, 0.067, 0.071] : [0.914, 0.906, 0.898]
    // Smooth copies of what should be shown. They run after the real values.
    let mid = 0.5, now: [number, number, number, number][] = [], o = live.current.open, yaw = 0, pitch = 0, sx = 0, sy = 0, px = 0, py = 0, w = 0, h = 0, seen = true, id = 0, n = 0, last = 0, scale = 1, drag: [number, number, number, number] | null = null
    const goal = () => { const c = live.current, top = Math.max(...c.plates.map((p) => Math.abs(p.push)), 1e-9); return layout(c.plates, c.open).map(([y, half], i) => [y, half, c.plates[i].push >= 0 ? 1 : -1, Math.abs(c.plates[i].push) / top] as [number, number, number, number]) }
    const draw = (t: number) => {
      id = 0
      const slim = el.clientWidth < 560
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); if (last && t - last > 60 && n < 3 && scale > 0.5) scale *= 0.85; last = t
      const c = live.current, k = Math.min(window.devicePixelRatio || 1, 1.5) * scale, W = Math.round(el.clientWidth * k), H = Math.round(el.clientHeight * k)
      if (W < 2 || H < 2) return
      if (W !== w || H !== h) { w = el.width = W; h = el.height = H; gl.bindTexture(gl.TEXTURE_2D, pic); gl.texImage2D(gl.TEXTURE_2D, 0, soft ? gl.RGBA16F : gl.RGBA8, W, H, 0, gl.RGBA, soft ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, buf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pic, 0); n = 0 }
      const want = goal(), e = calm ? 1 : 1 - Math.exp(-dt * 7); let moved = Math.abs(c.open - o) + Math.abs(px - sx) + Math.abs(py - sy)
      if (now.length !== want.length) { now = want.map((v, i) => now[i] ?? [v[0] + 0.5, 0.001, v[2], v[3]]); moved = 1 }
      now = now.map((v, i) => { const g = want[i]; moved += Math.abs(g[0] - v[0]) + Math.abs(g[1] - v[1]) * 4; return [v[0] + (g[0] - v[0]) * e, v[1] + (g[1] - v[1]) * e, g[2], v[3] + (g[3] - v[3]) * e] })
      const tall = want.length ? want[0][0] + want[0][1] : 1; if (!n && !last) mid = tall / 2; moved += Math.abs(tall / 2 - mid); mid += (tall / 2 - mid) * e
      o += (c.open - o) * e; sx += (px - sx) * e; sy += (py - sy) * e
      if (moved > 0.0015 || drag) n = 0; else { now = want; o = c.open }
      const turnNow = c.turn + yaw + sx * 0.14, tiltNow = Math.max(0.06, Math.min(1.2, c.tilt + pitch + sy * 0.05)), dist = (w / h < 0.9 ? 12.6 / Math.max(0.5, w / h) * 0.72 : 9.6) / (slim ? 0.76 : c.zoom) * Math.max(1, 0.62 + mid * 0.5)
      gl.viewport(0, 0, w, h); gl.useProgram(scene); gl.bindFramebuffer(gl.FRAMEBUFFER, buf)
      gl.uniform2f(at('res'), w, h); const sh = slim ? -0.16 * (w / h) : c.shift[0] * Math.min(1, (w / h) / 1.4)
      gl.uniform2f(at('shift'), sh, c.shift[1]); gl.uniform2f(at('jit'), n ? Math.random() - 0.5 : 0, n ? Math.random() - 0.5 : 0); gl.uniform1f(at('frame'), (n % 97) + (t % 1000) / 1000); gl.uniform1f(at('open'), o); gl.uniform1f(at('mid'), mid); gl.uniform1f(at('turn'), turnNow); gl.uniform1f(at('tilt'), tiltNow); gl.uniform1f(at('dist'), dist); gl.uniform1f(at('dark'), dark ? 1 : 0); gl.uniform3fv(at('page'), page); gl.uniform1i(at('count'), now.length)
      if (now.length) gl.uniform4fv(at('plate'), new Float32Array([...now.flat(), ...Array<number>((MOST - now.length) * 4).fill(0)]))
      // While nothing moves, every new frame is averaged with the ones before. Noise and jagged edges disappear.
      if (n) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA) } else gl.disable(gl.BLEND)
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(show); gl.bindTexture(gl.TEXTURE_2D, pic); gl.drawArrays(gl.TRIANGLES, 0, 3)
      n++
      const [ct, st, cp, sp] = [Math.cos(turnNow), Math.sin(turnNow), Math.cos(tiltNow), Math.sin(tiltNow)], ratio = el.clientHeight
      let above = -1e9
      tags.current.forEach((tag, i) => {
        if (!tag || !now[i]) return
        const p = [1, now[i][0] - mid, -0.7], x = ct * p[0] - st * p[2], zz = st * cp * p[0] + sp * p[1] + ct * cp * p[2], y = -st * sp * p[0] + cp * p[1] - ct * sp * p[2], dz = dist - zz
        above = Math.max(above + (el.clientWidth < 500 ? 31 : 37), el.clientHeight / 2 - (y / dz * 3.1 + c.shift[1]) * ratio)
        tag.style.transform = `translate(${(x / dz * 3.1 + sh) * ratio + el.clientWidth / 2}px, ${above}px)`; tag.style.opacity = String(Math.max(0, Math.min(1, o * 3 - 1.9)))
      })
      if (n < (soft ? 48 : 1) || moved > 0.0015) poke()
    }
    const poke = () => { if (!id && seen) id = requestAnimationFrame(draw) }
    wake.current = poke
    const move = (e: PointerEvent) => {
      if (drag) { yaw = Math.max(-1.1, Math.min(1.1, drag[2] - (e.clientX - drag[0]) * 0.006)); pitch = Math.max(-0.3, Math.min(0.7, drag[3] + (e.clientY - drag[1]) * 0.004)); n = 0; poke(); return }
      if (calm) return
      const b = el.getBoundingClientRect(); if (e.clientY < b.top || e.clientY > b.bottom) return
      const nx = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width) * 2 - 1)), ny = Math.max(-1, Math.min(1, ((e.clientY - b.top) / b.height) * 2 - 1))
      if (Math.abs(nx - px) + Math.abs(ny - py) > 0.02) { px = nx; py = ny; poke() }
    }
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') { drag = [e.clientX, e.clientY, yaw, pitch]; el.setPointerCapture(e.pointerId) } }, up = () => { drag = null }
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { n = 0; poke() }), eye = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([x]) => { seen = x.isIntersecting; last = 0; poke() })
    size?.observe(el); eye?.observe(el); window.addEventListener('pointermove', move, { passive: true }); el.addEventListener('pointerdown', down); window.addEventListener('pointerup', up); poke()
    return () => { cancelAnimationFrame(id); size?.disconnect(); eye?.disconnect(); window.removeEventListener('pointermove', move); el.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); gl.deleteProgram(scene); gl.deleteProgram(show); gl.deleteTexture(pic); gl.deleteFramebuffer(buf) }
  }, [dark])
  return (
    <div className="glass" role="img" aria-label={label}><canvas ref={canvas} hidden={!works} />
      {!works && <div className="glass-flat" aria-hidden>{shown.map((p) => <i key={p.name} className={p.push >= 0 ? 'up' : 'down'} style={{ height: 10 + 50 * Math.abs(p.push) / Math.max(...shown.map((x) => Math.abs(x.push)), 1e-9) }} />)}</div>}
      {labels && works && <div className="glass-tags" aria-hidden>{shown.map((p, i) => <div key={p.name} ref={(t) => { tags.current[i] = t }}><span><b>{p.name}</b><small>{p.value}</small><em className={p.push >= 0 ? 'up' : 'down'}>{p.note}</em></span></div>)}</div>}
      {children}</div>
  )
}
