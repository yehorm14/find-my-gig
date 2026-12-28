// One WebGL pass: a flat graphic scene (ground, neck, frets, strings, words) and up to two lenses that refract it.
// The scene is drawn from formulas, so lines stay sharp under magnification. Frames are drawn only while something moves.
const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`
const FRAG = `
precision highp float;
uniform vec2 uSize; uniform float uDpr;
uniform sampler2D uText, uDim, uLit;
uniform vec3 uWall, uBeamC, uFloorC, uInk;
uniform float uFloor;          // y of the stage edge
uniform vec2 uCam;             // world x in the middle of the screen, zoom
uniform vec4 uArt;             // world rect the instrument pictures cover
uniform vec3 uBeam;            // screen x, half width at the floor, strength
uniform vec3 uSlot[5];         // per instrument: world x, half width, how lit
uniform vec4 uLens[2];         // centre x, centre y, half width, half height
uniform vec4 uMat[2];          // strength, white tint, zoom, solid
uniform vec2 uRad; uniform vec2 uLight; uniform float uAnchor[2]; // face magnification is centred on this x

float cover(float d){ return clamp(.5 - d*uDpr, 0., 1.); }

float word(vec2 p){ return texture2D(uText,p/uSize).a; }
vec3 scene(vec2 p){
  float up=clamp((uFloor-p.y)/uFloor,0.,1.);
  vec3 col=mix(uWall,uBeamC,uBeam.z*cover(abs(p.x-uBeam.x)-uBeam.y*mix(1.,.16,up)));
  col=mix(col,uFloorC,cover(uFloor-p.y));
  vec2 q=vec2((p.x-.5*uSize.x)/uCam.y+uCam.x, uFloor+(p.y-uFloor)/uCam.y);
  vec2 uv=(q-uArt.xy)/uArt.zw;
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
    float lit=0.;
    for(int i=0;i<5;i++) lit+=uSlot[i].z*step(abs(q.x-uSlot[i].x),uSlot[i].y);
    vec4 a=mix(texture2D(uDim,uv),texture2D(uLit,uv),clamp(lit,0.,1.));
    col=col*(1.-a.a)+a.rgb;
  }
  return col;
}

float sdf(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }

void lens(inout vec3 col, vec2 p, vec4 L, vec4 M, float ax, float cap){
  if(M.x<.004) return;
  vec2 c=p-L.xy, b=L.zw; float r=min(cap,min(b.x,b.y));
  float d=sdf(c,b,r);
  if(d>90.) return;
  // contact shadow
  float s=sdf(c-vec2(0.,r*.22),b,r);
  col *= 1.-.22*M.x*exp(-max(s,0.)/(r*.24))*step(0.,d+1.);
  float a=cover(d); if(a<=0.) return;
  vec2 e=vec2(.75,0.);
  vec2 n=vec2(sdf(c+e.xy,b,r)-sdf(c-e.xy,b,r), sdf(c+e.yx,b,r)-sdf(c-e.yx,b,r));
  n/=max(length(n),1e-4);
  // squircle shoulder: flat face, steep rim. Entry ray bent by Snell's law through a slab of thickness T.
  float bez=r*.8, q=1.-clamp(-d/bez,0.,1.), q3=q*q*q;
  float slope=q3/pow(max(1.-q3*q,.004),.75);
  vec3 ray=refract(vec3(0.,0.,-1.),normalize(vec3(n*slope,1.)),1./1.46);
  vec2 off=ray.xy/max(-ray.z,.15)*r*1.3;
  vec2 z=vec2(ax,L.y), base=z+(p-z)/M.z;
  vec3 g;
  if(M.w>.5) g=mix(vec3(1.),uInk,word(p));
  else {
    g=vec3(scene(base+off*.965).r,scene(base+off).g,scene(base+off*1.035).b);
    g=mix(g,vec3(1.),M.y*(1.-.55*q));
    g=mix(g,uInk,word(base+off)*(1.-smoothstep(.55,.78,q)));
    // light catches the rim on two opposite sides
    float f=dot(n,uLight); float edge=smoothstep(2.2,.2,abs(-d-1.2));
    g+=edge*(.75*pow(max(f,0.),1.6)+.45*pow(max(-f,0.),2.4)+.10);
    g+=.16*q3*max(f,0.);
    g-=.13*q3*max(-f,0.);
  }
  col=mix(col,g,a*M.x);
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uSize.y*uDpr-gl_FragCoord.y)/uDpr;
  vec3 col=mix(scene(p),uInk,word(p));
  lens(col,p,uLens[0],uMat[0],uAnchor[0],uRad.x);
  lens(col,p,uLens[1],uMat[1],uAnchor[1],uRad.y);
  gl_FragColor=vec4(col,1.);
}`

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
const mq = q => typeof matchMedia === 'function' && matchMedia(q).matches
export const calm = () => mq('(prefers-reduced-motion: reduce)')
const solid = () => mq('(prefers-reduced-transparency: reduce)') || mq('(prefers-contrast: more)')
const spring = (s, target, dt, response) => { // critically damped
  const w = 6.2832 / response
  s.v += (-w * w * (s.x - target) - 2 * w * s.v) * dt
  s.x += s.v * dt
}
const KEYS = ['x', 'y', 'w', 'h']

export class Glass {
  constructor(root, canvas, opts) {
    this.root = root; this.canvas = canvas; this.opts = opts
    this.lens = null; this.visible = true
    const gl = this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
    this.ok = !!gl && this.build()
    root.classList.toggle('no-gl', !this.ok)
    this.off = []
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); this.off.push(() => t.removeEventListener(e, f, o)) }
    on(canvas, 'webglcontextlost', e => { e.preventDefault(); this.ok = false; root.classList.add('no-gl') })
    on(canvas, 'webglcontextrestored', () => { this.ok = this.build(); root.classList.toggle('no-gl', !this.ok); this.measure() })
    on(document, 'visibilitychange', () => this.kick())
    on(window, 'scroll', () => this.kick(), { passive: true })
    for (const q of ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)']) on(matchMedia(q), 'change', () => this.kick())
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick() }); this.io.observe(root)
    this.ro = new ResizeObserver(() => this.measure()); this.ro.observe(root)
    document.fonts?.ready.then(() => !this.dead && this.measure())
    this.measure()
  }
  build() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o }
    const p = gl.createProgram()
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false
    gl.useProgram(p)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a')
    gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0)
    this.u = n => (this.u[n] ??= gl.getUniformLocation(p, n))
    const c = this.opts.colors
    for (const k in c) gl.uniform3fv(this.u('u' + k), rgb(c[k]))
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    this.tex = ['uText', 'uDim', 'uLit'].map((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.u(n), i)
      for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v])
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      return t
    })
    gl.uniform2f(this.u('uLight'), -.5, -.866)
    return true
  }
  rect(el) { const a = el.getBoundingClientRect(), b = this.root.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height } }
  measure() {
    const w = this.root.clientWidth, h = this.root.clientHeight
    if (!w || !h) return
    this.w = w; this.h = h
    const dpr = this.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (w * h)))
    this.words = [...this.root.querySelectorAll('[data-word]')]
    if (this.ok) {
      const gl = this.gl
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr)
      gl.viewport(0, 0, this.canvas.width, this.canvas.height)
      // Words are painted from the live DOM text, so the picture and the real controls always line up.
      const t = document.createElement('canvas'), x = t.getContext('2d')
      const ts = Math.max(dpr, Math.min(2, Math.sqrt(8e6 / (w * h))), 1) // oversampled, because the glass magnifies it
      t.width = Math.round(w * ts); t.height = Math.round(h * ts); x.scale(ts, ts)
      x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'
      for (const el of this.words) {
        const s = getComputedStyle(el), r = this.rect(el), size = parseFloat(s.fontSize)
        x.font = `${s.fontWeight} ${size}px "Figtree Variable"`
        if ('letterSpacing' in x) x.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
        x.globalAlpha = +(el.dataset.alpha || 1)
        x.fillText(el.textContent, r.x, r.y + r.h / 2 + size * .345)
      }
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t)
      gl.uniform2f(this.u('uSize'), w, h); gl.uniform1f(this.u('uDpr'), dpr)
    }
    this.arrange()
    this.place(false)
  }
  // Where everything stands. Wide: each instrument over its own label. Phone: one instrument fills the stage and the camera follows the glass.
  arrange() {
    if (!this.slide) return
    const { w } = this, rows = [...this.slide.track.querySelectorAll('[data-row]')].map(e => this.rect(e)), band = parseFloat(getComputedStyle(this.slide.track).getPropertyValue('--band'))
    const F = this.floor = rows[0].y + rows[0].h - band, room = F - this.opts.top(w), art = this.opts.art
    this.centres = rows.map(r => r.x + r.w / 2)
    let u, xs
    if (w >= 760) {
      u = Math.min(room / 500, ...art.map((a, i) => rows[i + 1].w * .9 / a.vb[2]))
      xs = art.map((a, i) => this.centres[i + 1]); this.cams = rows.map(() => [w / 2, 1])
      this.beams = art.map((a, i) => [xs[i], Math.min(rows[i + 1].w * .62, a.vb[2] * u * .5 + 60)])
    } else {
      u = Math.min(room / 505, w * .8 / 508); let x = 0
      xs = art.map(a => { const c = x + a.vb[2] * u / 2; x += a.vb[2] * u + w * .16; return c }); x -= w * .16
      this.cams = [[x / 2, (w - 24) / x], ...xs.map(c => [c, 1])]
      this.beams = art.map((a, i) => [xs[i], a.vb[2] * u * .5 + 34])
    }
    this.xs = xs; this.half = art.map(a => a.vb[2] * u / 2 + 8)
    const x0 = Math.min(...xs.map((c, i) => c - this.half[i])), x1 = Math.max(...xs.map((c, i) => c + this.half[i])), hh = 512 * u
    this.box = [x0, F - hh, x1 - x0, hh + 6]
    if (!this.ok) return
    const ts = Math.min(this.dpr * 1.15, 4096 / (x1 - x0)), gl = this.gl, job = this.job = {}
    ;['dim', 'lit'].forEach((k, n) => {
      const W = Math.round(this.box[2] * ts), H = Math.round(this.box[3] * ts)
      const im = new Image(); im.onload = () => {
        if (this.job !== job || this.dead || !this.ok) return
        const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(im, 0, 0, W, H)
        gl.activeTexture(gl.TEXTURE1 + n); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); this.kick()
      }
      im.src = this.opts.paint(k, art.map((a, i) => ({ svg: a.svg, x: xs[i] - (a.vb[0] + a.vb[2] / 2) * u, y: F, u })), this.box, W, H)
    })
    gl.uniform1f(this.u('uFloor'), F); gl.uniform4fv(this.u('uArt'), this.box)
  }
  // Which instrument was tapped on the stage, if any
  hit(x, y) {
    if (!this.xs || y > this.floor) return -1
    const [c, z] = this.camera(this.t()), q = (x - this.w / 2) / z + c
    return this.xs.findIndex((a, i) => Math.abs(q - a) < Math.max(this.half[i], 30))
  }
  // Position of the glass counted in labels: 0 is All, 1 the first instrument, 1.5 halfway to the next
  t() {
    const c = this.lens.x.x + this.lens.w.x / 2, C = this.centres; let i = 0
    while (i < C.length - 2 && c > C[i + 1]) i++
    return Math.min(C.length - 1, Math.max(0, i + (c - C[i]) / (C[i + 1] - C[i])))
  }
  between(list, t) { const i = Math.min(list.length - 2, Math.max(0, Math.floor(t))), f = Math.min(1, Math.max(0, t - i)), e = f * f * (3 - 2 * f); return list[i].map((v, k) => v + (list[i + 1][k] - v) * e) }
  camera(t) { return this.between(this.cams, t) }
  bind(slide) { this.slide = slide; this.measure() }
  targetRect(i) {
    const { track, axis } = this.slide, row = track.querySelectorAll('[data-row]')[i]
    const r = this.rect(row), t = this.rect(track)
    return axis === 'y' ? { x: t.x, w: t.w, y: r.y, h: r.h } : { x: r.x, w: r.w, y: t.y, h: t.h }
  }
  place(animate = true) {
    if (this.slide) {
      const r = this.goal = this.targetRect(this.slide.index)
      if (!this.lens || !animate || calm()) this.lens = Object.fromEntries(KEYS.map(k => [k, { x: r[k], v: 0 }]))
          }
    this.kick()
  }
  // Drag keeps the grab offset; release throws the glass to the row its momentum would reach.
  grab(pos) { const a = this.slide.axis; this.drag = { off: pos - this.lens[a].x, hist: [[performance.now(), pos]] }; this.goal = this.targetRect(this.slide.index) }
  pull(pos) {
    if (!this.drag) return
    const a = this.slide.axis, s = a === 'y' ? 'h' : 'w', n = this.slide.count
    const lo = this.targetRect(0)[a], hi = this.targetRect(n - 1)[a]
    let p = pos - this.drag.off
    const rub = o => o * 90 / (90 + Math.abs(o) * 1.4)
    if (p < lo) p = lo + rub(p - lo); if (p > hi) p = hi + rub(p - hi)
    this.lens[a].x = p; this.lens[a].v = 0
    const h = this.drag.hist; h.push([performance.now(), pos]); while (h.length > 2 && h.at(-1)[0] - h[0][0] > 90) h.shift()
    const i = this.nearest(p + this.lens[s].x / 2)
    const g = this.targetRect(i); this.goal = { ...g }
    this.kick(); return i
  }
  drop() {
    if (!this.drag) return
    const a = this.slide.axis, s = a === 'y' ? 'h' : 'w', h = this.drag.hist, dt = h.at(-1)[0] - h[0][0]
    const v = dt > 8 && performance.now() - h.at(-1)[0] < 80 ? (h.at(-1)[1] - h[0][1]) / dt * 1000 : 0
    this.drag = null; this.lens[a].v = calm() ? 0 : v
    const i = this.nearest(this.lens[a].x + this.lens[s].x / 2 + v * .12)
    this.goal = this.targetRect(i); this.kick(); return i
  }
  nearest(c) {
    const a = this.slide.axis, s = a === 'y' ? 'h' : 'w'; let best = 0, bd = 1e9
    for (let i = 0; i < this.slide.count; i++) { const r = this.targetRect(i), d = Math.abs(r[a] + r[s] / 2 - c); if (d < bd) { bd = d; best = i } }
    return best
  }
  kick() { if (!this.raf && !this.dead && this.visible && !document.hidden) this.raf = requestAnimationFrame(t => this.frame(t)) }
  frame(now) {
    this.raf = 0
    const dt = Math.min((now - (this.last ?? now - 16)) / 1000, .034); this.last = now
    let busy = false
    if (this.lens) {
      const L = this.lens, still = calm()
      for (const k of KEYS) {
        if (this.drag && k === this.slide.axis) continue
        const s = L[k]
        if (still) { s.x = this.goal[k]; s.v = 0; continue }
        for (let i = 0; i < 4; i++) spring(s, this.goal[k], dt / 4, .38)
        if (Math.abs(s.x - this.goal[k]) > .05 || Math.abs(s.v) > 2) busy = true; else { s.x = this.goal[k]; s.v = 0 }
      }
      const { node } = this.slide
      node.style.transform = `translate3d(${L.x.x}px,${L.y.x}px,0)`; node.style.width = L.w.x + 'px'; node.style.height = L.h.x + 'px'
    }
    if (this.ok) this.draw()
    if (busy) this.kick(); else this.last = undefined
  }
  draw() {
    const gl = this.gl, L = this.lens, s = solid() ? 1 : 0
    const lens = [0, 0, 1, 1, 0, 0, 1, 1], mat = [0, 0, 1, 0, 0, 0, 1, 0], anchor = [0, 0]
    if (L) {
      // squash along the direction of travel
      const sq = Math.min(Math.abs(L[this.slide.axis].v) / 9000, .07), y = this.slide.axis === 'y'
      const hw = L.w.x / 2 * (y ? 1 - sq * .25 : 1 + sq * 1.6) + (this.w < 760 ? 7 : 0), hh = L.h.x / 2 * (y ? 1 + sq * 1.6 : 1 - sq)
      anchor[0] = y ? L.x.x + L.h.x * 1.6 : L.x.x + L.w.x / 2
      lens.splice(0, 4, L.x.x + L.w.x / 2, L.y.x + L.h.x / 2, hw, hh); mat.splice(0, 4, 1, this.opts.tint ?? .2, y ? 1.07 : 1.06, s)
    }
    const nav = document.querySelector('[data-nav]')
    if (nav) {
      const r = this.rect(nav), k = Math.max(0, 1 - scrollY / 48)
      if (k > 0 && r.y + r.h < this.h) { anchor[1] = r.x + r.w / 2; lens.splice(4, 4, r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2); mat.splice(4, 4, k, .34, 1.04, s) }
    }
    gl.uniform4fv(this.u('uLens'), lens); gl.uniform4fv(this.u('uMat'), mat); gl.uniform1fv(this.u('uAnchor'), anchor)
    if (!L || !this.cams) return
    const t = this.t(), cam = this.camera(t), b = this.between([this.beams[0], ...this.beams], t)
    gl.uniform2f(this.u('uRad'), parseFloat(getComputedStyle(this.slide.node).borderTopLeftRadius) || 30, 999)
    gl.uniform2fv(this.u('uCam'), cam)
    gl.uniform3f(this.u('uBeam'), (b[0] - cam[0]) * cam[1] + this.w / 2, b[1] * cam[1], Math.min(1, t * t))
    gl.uniform3fv(this.u('uSlot'), this.xs.flatMap((x, i) => [x, this.half[i], Math.max(0, 1 - Math.abs(t - i - 1), 1 - t)]))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.off.forEach(f => f()); this.io.disconnect(); this.ro.disconnect() }
}

// Displacement map for the one piece of glass that floats over ordinary page content (Chromium only).
export function navMap(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d'), im = x.createImageData(w, h), r = h / 2, bez = r * .62
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = i + .5 - w / 2, py = j + .5 - r, qx = px - Math.max(-(w / 2 - r), Math.min(w / 2 - r, px)), l = Math.hypot(qx, py) || 1
    const q = 1 - Math.min(1, Math.max(0, (r - l) / bez)), a = Math.atan(q ** 3 / Math.max(1 - q ** 4, .004) ** .75)
    const m = Math.tan(a - Math.asin(Math.sin(a) / 1.46)) * .95, o = (j * w + i) * 4
    im.data[o] = 128 - qx / l * m * 127; im.data[o + 1] = 128 - py / l * m * 127; im.data[o + 2] = 128; im.data[o + 3] = 255
  }
  x.putImageData(im, 0, 0); return c.toDataURL()
}
// Safari and Firefox parse url() in backdrop-filter but do not bend anything, so this has to ask who is rendering.
export const bendsPage = () => /Chrom(e|ium)\//.test(navigator.userAgent)
