// Skyline browser host: the JavaScript twin of native/host.c. Canvas, WebGL 2, input, sound, settings and web requests.
// No simulation or drawing decisions are made here; every function answers one `extern service` call of the Blood code.
'use strict';
const SkyHost = (() => {
  let ex = null, gl = null, cv = null, H8, HF, HF64, HI, maxan = 1, clip = false, pak = null;
  const log = [], td = new TextDecoder(), te = new TextEncoder(), errs = new Set();
  const say = s => { log.push(s); if (log.length > 400) log.shift(); console.log('[skyline] ' + s); };
  const mem = () => { if (!H8 || H8.buffer !== ex.memory.buffer) { const b = ex.memory.buffer; H8 = new Uint8Array(b); HF = new Float32Array(b); HF64 = new Float64Array(b); HI = new Int32Array(b); } };
  const str = (p, n) => { mem(); p >>>= 0; return td.decode(H8.subarray(p, p + (n >>> 0))); };
  const put = (p, n, s) => { mem(); const b = te.encode(s).subarray(0, n >>> 0); H8.set(b, p >>> 0); return BigInt(b.length); };

  // ---- window and input ----
  let ww = 1280, wh = 720, focus = 1, scale = 1; const keys = new Uint8Array(256), hits = [], chars = [];
  const mo = { x: 0, y: 0, dx: 0, dy: 0, w: 0, b: 0, c: 0, d: 0 }, stick = { on: 0, x: 0, y: 0, yaw: 0, brake: 0, thr: -1 };
  // A phone gets its own layout, measured in CSS pixels. Tablets and touch laptops keep the large one.
  const touch = matchMedia('(pointer:coarse)').matches || /[?&]touch/.test(location.search), phone = () => touch && Math.min(innerWidth, innerHeight) < 600; let fingers = 0, inset = [0, 0, 0, 0];
  const CODE = { Semicolon: 186, Equal: 187, Comma: 188, Minus: 189, Period: 190, Slash: 191, Backquote: 192, BracketLeft: 219, Backslash: 220, BracketRight: 221, Quote: 222, NumpadEnter: 13, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17, AltLeft: 18, AltRight: 18 };
  const vk = e => { const k = CODE[e.code]; if (k) return k; if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase().charCodeAt(0); const d = /^Digit(\d)$/.exec(e.code); return d ? 48 + +d[1] : e.keyCode & 255; };
  const press = (k, rep) => { if (hits.length < 200) hits.push(k | (rep ? 256 : 0)); keys[k] = 1; }, lift = k => { keys[k] = 0; };
  const size = () => { const dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); scale = Math.min(dpr, 4096 / Math.max(r.width, r.height, 1)); const w = Math.max(16, Math.round(r.width * scale)), h = Math.max(16, Math.round(r.height * scale)); if (w !== cv.width || h !== cv.height) { cv.width = w; cv.height = h; } ww = w; wh = h; const e = document.getElementById('inset'); if (e) { const c = getComputedStyle(e); inset = [c.paddingLeft, c.paddingTop, c.paddingRight, c.paddingBottom].map(v => parseFloat(v) || 0); } };
  function input() {
    addEventListener('resize', size); size(); if (window.ResizeObserver) { const ro = new ResizeObserver(size); ro.observe(cv); }
    addEventListener('keydown', e => {
      if (e.code === 'F5' || e.code === 'F12' || e.metaKey) return; const k = vk(e); press(k, e.repeat);
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey) { if (chars.length < 63) chars.push(e.key.codePointAt(0)); } e.preventDefault(); wake();
    });
    addEventListener('keyup', e => { lift(vk(e)); });
    addEventListener('blur', () => { focus = 0; keys.fill(0); mo.b = 0; }); addEventListener('focus', () => { focus = 1; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    const pts = new Map(); let pinch = 0;
    const at = e => { const r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) * scale, y = (e.clientY - r.top) * scale; return [x, y]; };
    cv.addEventListener('pointerdown', e => {
      wake(); focus = 1; const [x, y] = at(e); pts.set(e.pointerId, [x, y]); fingers = pts.size; try { cv.setPointerCapture(e.pointerId); } catch {}
      if (e.pointerType === 'touch' && pts.size > 1) { const p = [...pts.values()]; pinch = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); mo.b = 0; return; }
      mo.x = x; mo.y = y; const b = e.button === 2 ? 2 : e.button === 1 ? 4 : 1; mo.b |= b; mo.c |= b; const t = performance.now(); if (b === 1) { if (t - (mo.t || 0) < 400) mo.d = 1; mo.t = t; } e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      const [x, y] = at(e); if (pts.has(e.pointerId)) pts.set(e.pointerId, [x, y]);
      if (e.pointerType === 'touch' && pts.size > 1) { const p = [...pts.values()], d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); mo.w += (d - pinch) / (60 * scale); pinch = d; return; }
      mo.dx += x - mo.x; mo.dy += y - mo.y; mo.x = x; mo.y = y;
    });
    const up = e => { const was = pts.size; pts.delete(e.pointerId); fingers = pts.size; if (e.pointerType === 'touch' && was > 1) return; const b = e.button === 2 ? 2 : e.button === 1 ? 4 : 1; mo.b &= ~b; if (b === 1) mo.c |= 16; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); fingers = pts.size; mo.b = 0; });
    cv.addEventListener('wheel', e => { mo.w -= e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100; e.preventDefault(); }, { passive: false });
  }

  // ---- shaders ----
  const PRE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray; precision highp sampler2DShadow;
`, QLOD = `vec2 textureQueryLod(sampler2D s,vec2 u){ vec2 z=vec2(textureSize(s,0)),a=dFdx(u)*z,b=dFdy(u)*z; float l=max(0.,.5*log2(max(max(dot(a,a),dot(b,b)),1e-12))); return vec2(l); }
`;
  const src = (s, fs) => { if (!fs) for (const [t, a] of [['vec3', 'position'], ['vec3', 'normal'], ['vec2', 'uv'], ['mat4', 'instanceMatrix'], ['vec3', 'instanceColor']]) if ((s.match(new RegExp(`\\b${a}\\b`, 'g')) || []).length === 1) s = s.replace(new RegExp(`in ${t} ${a};`), ''); // WebGL refuses two declared inputs on one slot, even unused ones
    s = PRE + (fs && s.includes('textureQueryLod') ? QLOD : '') + s.replace(/^#version.*\n/, ''); if (!fs && !clip) { s = s.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void main_()') + '\nvoid main(){ main_(); gl_Position.z=2.*gl_Position.z-gl_Position.w; }\n'; } return s; };
  const ATTR = { position: 0, normal: 1, uv: 2, aAo: 3, aFlag: 3, aSz: 3, aTh: 3, instanceMatrix: 4, instanceColor: 8, aInst: 9, aInfo: 10, aUv: 11, aL: 12, iP: 13, iQ: 14, aCol: 15, aS: 13, aAge: 1, aLife: 2, aSize: 3, aB: 9 };
  const progs = [null], built = new Map(); let cur = 0;
  function start(name, vs, fs) {
    const p = gl.createProgram(), a = gl.createShader(gl.VERTEX_SHADER), b = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(a, src(vs, false)); gl.shaderSource(b, src(fs, true)); gl.compileShader(a); gl.compileShader(b); gl.attachShader(p, a); gl.attachShader(p, b);
    for (const k in ATTR) gl.bindAttribLocation(p, ATTR[k], k); gl.linkProgram(p); const o = { p, a, b, name }; built.set(name, o); return o;
  }
  const hsh = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
  const hmem = (p, n) => { mem(); p >>>= 0; let h = 2166136261; for (let i = 0; i < n; i++) h = Math.imul(h ^ H8[p + i], 16777619); return h | 0; };
  const text = new Map(); // sources of programs that have not been started yet
  function finish(slot) {
    const o = built.get(slot.name) || start(slot.name, ...text.get(slot.name)); slot.todo = null; slot.p = o.p;
    if (!gl.getProgramParameter(o.p, gl.LINK_STATUS)) { for (const s of [o.a, o.b]) { const l = gl.getShaderInfoLog(s); if (l) say(`shader ${o.name}: ${l.slice(0, 900)}`); } say(`link ${o.name}: ${(gl.getProgramInfoLog(o.p) || '').slice(0, 900)}`); errs.add('shader ' + o.name); return; }
    gl.deleteShader(o.a); gl.deleteShader(o.b); const u = new Map(); let unit = 0; gl.useProgram(o.p); const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(o.p, i), loc = gl.getUniformLocation(o.p, q.name); if (!loc) continue; const v = { loc, type: q.type, size: q.size, unit: -1, target: 0 };
      const t = { 0x8B5E: 0x0DE1, 0x8B62: 0x0DE1, 0x8B5F: 0x806F, 0x8DC1: 0x8C1A, 0x8DC4: 0x8C1A, 0x8B60: 0x8513 }[q.type]; if (t) { v.unit = unit++; v.target = t; gl.uniform1i(loc, v.unit); } u.set(hsh(q.name.replace(/\[.*$/, '')), v); }
    slot.u = u; slot.units = unit;
  }
  const uni = (p, n) => progs[cur].u.get(hmem(p, n));

  // ---- textures, targets, meshes. Numbers handed to Blood index these tables. ----
  const table = () => { const a = [null], free = []; return { a, add: v => { const i = free.length ? free.pop() : a.length; a[i] = v; return i; }, del: i => { a[i] = null; free.push(i); } }; };
  const T = table(), B = table(), V = table(), rts = [null];
  const IF = [0x8058, 0x8C43, 0x881A, 0x822E, 0x8CAC, 0x8229, 0x81A6], EF = [0x1908, 0x1908, 0x1908, 0x1903, 0x1902, 0x1903, 0x1902];
  const lv = (w, h) => 32 - Math.clz32(Math.max(w, h));
  const hold = t => { gl.activeTexture(gl.TEXTURE0 + 31 % maxUnits); gl.bindTexture(t.target, t.t); }; let maxUnits = 32;
  function tpar(t, filter, wrap) { const g = t.target, W = 0x2901, C = 0x812F; gl.texParameteri(g, 0x2801, filter === 0 ? 0x2600 : filter === 1 ? 0x2601 : 0x2703); gl.texParameteri(g, 0x2800, filter === 0 ? 0x2600 : 0x2601); gl.texParameteri(g, 0x2802, wrap ? W : C); gl.texParameteri(g, 0x2803, wrap === 1 ? W : C); gl.texParameteri(g, 0x8072, wrap === 1 ? W : C); if (filter === 2 && maxan > 1) gl.texParameterf(g, 0x84FE, Math.min(8, maxan)); }
  function tex(w, h, fmt, filter, wrap, data, type) { const t = { t: gl.createTexture(), target: 0x0DE1 }; hold(t); gl.texStorage2D(0x0DE1, filter === 2 ? lv(w, h) : 1, IF[fmt], w, h); tpar(t, filter, wrap); if (data) { gl.texSubImage2D(0x0DE1, 0, 0, 0, w, h, EF[fmt], type, data); if (filter === 2) gl.generateMipmap(0x0DE1); } return T.add(t); }
  const f32 = (p, n) => { mem(); p >>>= 0; return HF.subarray(p >> 2, (p >> 2) + n); }, u8 = (p, n) => { mem(); p >>>= 0; return H8.subarray(p, p + n); };
  const lay = (div, stride, l, n) => { mem(); l = (l >>> 0) >> 2; for (let i = 0; i + 2 < n; i += 3) { const loc = HI[l + i]; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, HI[l + i + 1], gl.FLOAT, false, stride * 4, HI[l + i + 2] * 4); gl.vertexAttribDivisor(loc, div); } };
  const mk = (target, data, use) => { gl.bindVertexArray(null); const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return B.add(b); };
  let calls = 0, tris = 0, bound = 0; const held = new Int32Array(64); // which texture each unit holds
  /// WebGL refuses a draw while its own target is bound for reading. OpenGL only leaves the result undefined, so the game never reads it: hide it for this draw.
  const hide = on => { const r = rts[bound]; if (!r) return; const n = progs[cur].units; for (let u = 0; u < n; u++) if (held[u] && (held[u] === r.tex || held[u] === r.dep)) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(0x0DE1, on ? null : T.a[held[u]].t); hidden = on; } }; let hidden = false;
  const drop = i => { if (i && T.a[i]) { gl.deleteTexture(T.a[i].t); T.del(i); for (let u = 0; u < 64; u++) if (held[u] === i) held[u] = 0; } };

  // ---- sound: the game keeps about 60 ms queued; pieces are played back to back ----
  let ac = null, sEnd = 0; const SR = 48000;
  const wake = () => { if (ac && ac.state === 'suspended') ac.resume().catch(() => {}); };
  const queued = () => ac && ac.state === 'running' ? Math.max(0, Math.round((sEnd - ac.currentTime) * SR)) : 1 << 20;

  // ---- web requests ----
  const rq = []; let hbytes = 0; const wait = []; let live = 0;
  const pump = () => { while (live < 8 && wait.length) { const r = wait.shift(); if (r.dead) { rq[r.i] = null; continue; } live++; const c = new AbortController(), tm = setTimeout(() => c.abort(), 20000); r.c = c;
    fetch(r.url, { signal: c.signal, credentials: 'omit', referrerPolicy: 'origin' }).then(async q => { r.d = new Uint8Array(await q.arrayBuffer()); r.st = q.status; hbytes += r.d.length; }).catch(e => { r.st = -1; if (!errs.has(r.url.split('/')[2])) { errs.add(r.url.split('/')[2]); say(`http: ${r.url.slice(0, 150)} -> ${e.message}`); } }).finally(() => { clearTimeout(tm); live--; if (r.dead) rq[r.i] = null; pump(); }); } };

  const FONT = { Consolas: 'Consolas, "SF Mono", Menlo, "Roboto Mono", "DejaVu Sans Mono", monospace', 'Segoe UI': '"Segoe UI", system-ui, Roboto, "Helvetica Neue", Arial, sans-serif' };
  const store = { get: () => { let c = ''; try { c = localStorage.getItem('skyline.cfg') || ''; } catch {} return c || (matchMedia('(pointer:coarse)').matches ? 'hud=1\n' : ''); }, set: s => { try { localStorage.setItem('skyline.cfg', s); } catch {} } };
  let radio = () => 0;

  const env = {
    hx_log: (p, n) => say(str(p, n)), hx_log_open() {}, hx_open: () => 0,
    hx_info: (p, n) => put(p, n, info()), hx_pump: () => 0, hx_w: () => ww, hx_h: () => wh, hx_focus: () => focus, hx_key: k => keys[k & 255], hx_hit: () => hits.length ? hits.shift() : -1, hx_char: () => chars.length ? chars.shift() : -1,
    hx_mouse(p, n) { if (n < 8) return; mem(); const o = (p >>> 0) >> 3; HF64[o] = mo.x; HF64[o + 1] = mo.y; HF64[o + 2] = mo.dx; HF64[o + 3] = mo.dy; HF64[o + 4] = mo.w; HF64[o + 5] = mo.b; HF64[o + 6] = mo.c; HF64[o + 7] = mo.d; mo.dx = mo.dy = mo.w = mo.c = mo.d = 0; },
    hx_phone(p, n) { if (n < 8) return; mem(); const o = (p >>> 0) >> 3; HF64[o] = phone() ? scale : 0; for (let i = 0; i < 4; i++) HF64[o + 1 + i] = inset[i]; HF64[o + 5] = document.fullscreenEnabled ? 1 : 0; HF64[o + 6] = fingers; HF64[o + 7] = stick.thr; },
    hx_now: () => performance.now() / 1000, hx_unix_ms: () => Date.now(), hx_sleep() {}, hx_swap() {}, hx_ready: (p, n) => ready(str(p, n)) ? 1 : 0,
    hx_fullscreen() { const d = document; const p = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => phone() && screen.orientation?.lock?.('landscape')); p.catch(() => {}); },
    hx_msg: (p, n) => say(str(p, n)), hx_exe_dir: () => 0n,
    hx_pad(p, n) { if (n < 20) return; const o = f32(p, 20); o.fill(0); let g = null; try { g = [...navigator.getGamepads()].find(q => q && q.connected); } catch {}
      if (g && g.mapping === 'standard') { const b = i => g.buttons[i] ? g.buttons[i].value : 0; o[0] = 1; o[1] = g.axes[0]; o[2] = -g.axes[1]; o[3] = g.axes[2]; o[4] = -g.axes[3]; o[5] = b(6); o[6] = b(7); let m = 0; for (const [i, v] of [[12, 1], [13, 2], [14, 4], [15, 8], [9, 16], [8, 32], [10, 64], [11, 128], [4, 256], [5, 512], [0, 4096], [1, 8192], [2, 16384], [3, 32768]]) if (b(i) > .5) m |= v; o[7] = m; }
      else if (g) { const a = i => g.axes[i] || 0; o[8] = 1; o[9] = a(0); o[10] = a(1); o[11] = g.axes.length > 3 ? a(3) : 0; o[12] = a(2); let m = 0; g.buttons.forEach((b, i) => { if (b.pressed && i < 24) m |= 1 << i; }); o[15] = m; o[16] = -1; const h = g.axes[9]; if (h !== undefined && h <= 1) o[16] = Math.round((h + 1) * 3.5) * 45; }
      if (stick.on && !g) { o[0] = 1; o[1] = stick.x; o[2] = stick.y; o[3] = stick.yaw; } },
    hx_radio: (p, n) => radio(str(p, n)),
    hx_cfg_load: (p, n) => put(p, n, store.get()), hx_cfg_store: (p, n) => store.set(str(p, n)),

    // a program is only linked up on first use, so that the menu does not wait for shaders a flight needs
    g_prog(vp, vn, fp, fn, np, nn) { const name = str(np, nn); progs.push({ name, u: new Map(), todo: () => built.get(name) || start(name, str(vp, vn), str(fp, fn)) }); if (!built.has(name)) text.set(name, [str(vp, vn), str(fp, fn)]); return progs.length - 1; },
    g_use(p) { cur = p; const q = progs[p]; if (!q) return; if (q.todo) finish(q); gl.useProgram(q.p); },
    g_u(p, n, d, c) { const v = uni(p, n); if (!v) return; const o = (d >>> 0) >> 2, L = (k, w) => Math.min(Math.floor(c / w), v.size) * w; switch (v.type) { case 0x1406: gl.uniform1fv(v.loc, HF, o, L(0, 1)); break; case 0x8B50: gl.uniform2fv(v.loc, HF, o, L(0, 2)); break; case 0x8B51: gl.uniform3fv(v.loc, HF, o, L(0, 3)); break; case 0x8B52: gl.uniform4fv(v.loc, HF, o, L(0, 4)); break; case 0x8B5B: gl.uniformMatrix3fv(v.loc, false, HF, o, L(0, 9)); break; case 0x8B5C: gl.uniformMatrix4fv(v.loc, false, HF, o, L(0, 16)); break; case 0x1404: case 0x8B56: gl.uniform1i(v.loc, HF[o] | 0); } },
    g_u1(p, n, a) { const v = uni(p, n); if (!v) return; if (v.type === 0x1406) gl.uniform1f(v.loc, a); else if (v.type === 0x1404 || v.type === 0x8B56) gl.uniform1i(v.loc, a | 0); },
    g_u2(p, n, a, b) { const v = uni(p, n); if (v && v.type === 0x8B50) gl.uniform2f(v.loc, a, b); }, g_u3(p, n, a, b, c) { const v = uni(p, n); if (v && v.type === 0x8B51) gl.uniform3f(v.loc, a, b, c); }, g_u4(p, n, a, b, c, d) { const v = uni(p, n); if (v && v.type === 0x8B52) gl.uniform4f(v.loc, a, b, c, d); },
    g_t(p, n, t) { const v = uni(p, n); if (!v || v.unit < 0) return; const x = T.a[t]; gl.activeTexture(gl.TEXTURE0 + v.unit); gl.bindTexture(v.target, x && x.target === v.target ? x.t : null); held[v.unit] = t; },
    g_tex: (w, h, f, fi, wr, d, n) => tex(w, h, f, fi, wr, n ? u8(d, n) : null, gl.UNSIGNED_BYTE), g_texf: (w, h, f, fi, wr, d, n) => tex(w, h, f, fi, wr, n ? f32(d, n) : null, gl.FLOAT),
    g_tex_sub(t, x, y, w, h, f, d, n) { hold(T.a[t]); gl.texSubImage2D(0x0DE1, 0, x, y, w, h, EF[f], gl.UNSIGNED_BYTE, u8(d, n)); },
    g_tex3(w, h, n, arr) { const t = { t: gl.createTexture(), target: arr ? 0x8C1A : 0x806F }; hold(t); gl.texStorage3D(t.target, lv(w, h), IF[0], w, h, n); tpar(t, 2, 1); return T.add(t); },
    g_tex3_copy(t, z, x, y, w, h) { t = T.a[t]; hold(t); gl.copyTexSubImage3D(t.target, 0, 0, 0, z, x, y, w, h); },
    g_mips(t) { t = T.a[t]; if (!t) return; hold(t); gl.generateMipmap(t.target); }, g_tex_free: drop,
    g_rt(w, h, fmt, filter, wrap, depth) { let i = 1; while (rts[i]) i++; w = Math.max(1, w); h = Math.max(1, h); const r = { f: gl.createFramebuffer(), w, h, tex: 0, dep: 0 };
      if (fmt >= 0) r.tex = tex(w, h, fmt, filter, wrap, null); if (depth) { r.dep = tex(w, h, 4, 0, 0, null); if (depth === 2) { hold(T.a[r.dep]); gl.texParameteri(0x0DE1, 0x884C, 0x884E); gl.texParameteri(0x0DE1, 0x884D, 0x0206); gl.texParameteri(0x0DE1, 0x2801, 0x2601); gl.texParameteri(0x0DE1, 0x2800, 0x2601); } }
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); if (r.tex) gl.framebufferTexture2D(gl.FRAMEBUFFER, 0x8CE0, 0x0DE1, T.a[r.tex].t, 0); else gl.drawBuffers([gl.NONE]); if (r.dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, 0x8D00, 0x0DE1, T.a[r.dep].t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { say(`framebuffer incomplete: ${w} x ${h} format ${fmt} depth ${depth}`); errs.add('framebuffer'); } gl.bindFramebuffer(gl.FRAMEBUFFER, bound ? rts[bound].f : null); rts[i] = r; return i; },
    g_rt_tex: r => rts[r] ? rts[r].tex : 0, g_rt_dep: r => rts[r] ? rts[r].dep : 0, g_rt_free(i) { const r = rts[i]; if (!i || !r) return; gl.deleteFramebuffer(r.f); drop(r.tex); drop(r.dep); rts[i] = null; if (bound === i) bound = 0; },
    g_bind(r) { bound = rts[r] ? r : 0; gl.bindFramebuffer(gl.FRAMEBUFFER, bound ? rts[r].f : null); if (bound) gl.viewport(0, 0, rts[r].w, rts[r].h); else gl.viewport(0, 0, ww, wh); gl.disable(gl.SCISSOR_TEST); },
    g_view(x, y, w, h) { gl.viewport(x, y, w, h); gl.scissor(x, y, w, h); gl.enable(gl.SCISSOR_TEST); }, g_scissor(x, y, w, h) { if (w < 0) { gl.disable(gl.SCISSOR_TEST); return; } gl.scissor(x, y, w, Math.max(0, h)); gl.enable(gl.SCISSOR_TEST); },
    g_clear(k, r, g, b, a) { gl.clearColor(r, g, b, a); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clear(((k & 1) ? 0x4000 : 0) | ((k & 2) ? 0x100 : 0)); },
    g_state(bl, zt, zw, cull, offs) { if (bl) { gl.enable(gl.BLEND); if (bl === 1) gl.blendFuncSeparate(0x302, 0x303, 0, 1); else if (bl === 2) gl.blendFuncSeparate(0x302, 1, 0, 1); else if (bl === 3) gl.blendFuncSeparate(1, 0x303, 1, 0x303); else gl.blendFuncSeparate(1, 1, 0, 1); } else gl.disable(gl.BLEND); if (zt) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST); gl.depthMask(zw !== 0); if (cull) { gl.enable(gl.CULL_FACE); gl.cullFace(cull === 1 ? 0x405 : 0x404); } else gl.disable(gl.CULL_FACE); if (offs) { gl.enable(0x8037); gl.polygonOffset(offs, offs); } else gl.disable(0x8037); },
    g_colormask(on) { on = !!on; gl.colorMask(on, on, on, on); }, g_read(x, y, w, h, p, n) { if (n >= w * h * 4) gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, u8(p, n)); }, g_err: () => gl.getError(),
    g_buf: (d, n, dyn) => mk(gl.ARRAY_BUFFER, f32(d, n), dyn ? 0x88E8 : 0x88E4), g_buf_cap: n => mk(gl.ARRAY_BUFFER, n * 4, 0x88E8), g_buf_set(b, d, n) { gl.bindBuffer(gl.ARRAY_BUFFER, B.a[b]); gl.bufferData(gl.ARRAY_BUFFER, f32(d, n), 0x88E8); },
    g_ibuf(d, n) { mem(); d >>>= 0; return mk(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ex.memory.buffer, d, n), 0x88E4); }, g_buf_free(b) { if (b && B.a[b]) { gl.deleteBuffer(B.a[b]); B.del(b); } },
    g_vao(vb, stride, l, n, ib) { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, B.a[vb]); lay(0, stride, l, n); if (ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.a[ib]); gl.bindVertexArray(null); return V.add(v); },
    g_vao_inst(v, vb, stride, l, n) { gl.bindVertexArray(V.a[v]); gl.bindBuffer(gl.ARRAY_BUFFER, B.a[vb]); lay(1, stride, l, n); gl.bindVertexArray(null); }, g_vao_free(v) { if (v && V.a[v]) { gl.deleteVertexArray(V.a[v]); V.del(v); } },
    g_draw(v, mode, indexed, first, count, inst) { if (count <= 0 || inst <= 0) return; gl.bindVertexArray(V.a[v]); calls++; hide(true); if (mode === 4) tris += (count / 3 | 0) * inst; if (indexed) gl.drawElementsInstanced(mode, count, gl.UNSIGNED_INT, first * 4, inst); else gl.drawArraysInstanced(mode, first, count, inst); if (hidden) hide(false); if (dbg) check(); },
    g_calls: () => { const c = calls; calls = 0; return BigInt(c); }, g_tris: () => { const c = tris; tris = 0; return BigInt(c); },

    f_atlas(fp, fn, px, weight, w, h, out, on, met, mn) { if (on < w * h || mn < 224 * 6 + 2) return 0; const face = str(fp, fn), c = document.createElement('canvas'); c.width = w; c.height = h; const d = c.getContext('2d', { willReadFrequently: true }); d.fillStyle = '#000'; d.fillRect(0, 0, w, h); d.fillStyle = '#fff'; d.font = `${weight} ${px}px ${FONT[face] || FONT['Segoe UI']}`; d.textBaseline = 'alphabetic';
      const fm = d.measureText('Mg'), asc = Math.ceil(fm.fontBoundingBoxAscent || px), th = asc + Math.ceil(fm.fontBoundingBoxDescent || px * .3), lh = th + 3, m = new Float32Array(224 * 6 + 2); let x = 2, y = 2; m[1344] = asc; m[1345] = th;
      for (let k = 32; k < 256; k++) { const s = String.fromCharCode(k), q = d.measureText(s), a = -Math.ceil(q.actualBoundingBoxLeft), b = Math.max(1, Math.ceil(q.actualBoundingBoxRight) - a), pad = 3, cw = b + pad * 2 + 2; if (x + cw + 2 > w) { x = 2; y += lh; } if (y + lh > h) break; d.fillText(s, x + pad - a, y + asc); const i = (k - 32) * 6; m[i] = x; m[i + 1] = y; m[i + 2] = cw; m[i + 3] = th; m[i + 4] = a - pad; m[i + 5] = q.width; x += cw + 2; }
      const px4 = d.getImageData(0, 0, w, h).data; mem(); out >>>= 0; for (let i = 0, n = w * h; i < n; i++) H8[out + i] = px4[i * 4 + 1]; HF.set(m, (met >>> 0) >> 2); return 1; },

    a_open() { try { ac = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR, latencyHint: 'interactive' }); return 1; } catch { return 0; } }, a_queued: () => queued(),
    a_push(p, n) { if (!ac || ac.state !== 'running' || n < 2) return; const d = f32(p, n), k = n >> 1, b = ac.createBuffer(2, k, SR), L = b.getChannelData(0), R = b.getChannelData(1); for (let i = 0; i < k; i++) { L[i] = d[i * 2]; R[i] = d[i * 2 + 1]; } const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); if (sEnd < ac.currentTime) sEnd = ac.currentTime + .005; s.start(sEnd); sEnd += k / SR; },

    h_get(p, n) { let i = 0; while (i < 256 && rq[i]) i++; if (i > 255) return -1; const r = { i, url: str(p, n), st: 0, d: null, dead: false }; rq[i] = r; wait.push(r); pump(); return i; }, h_state: i => i < 0 || !rq[i] ? -1 : rq[i].st, h_len: i => BigInt(rq[i] && rq[i].d ? rq[i].d.length : 0),
    h_take(i, p, n) { const r = rq[i]; if (r && r.d && n) { mem(); H8.set(r.d.subarray(0, n), p >>> 0); } rq[i] = null; }, h_cancel(i) { const r = rq[i]; if (i < 0 || !r) return; if (r.st) rq[i] = null; else { r.dead = true; if (r.c) r.c.abort(); } }, h_bytes: () => BigInt(hbytes),
    p_size: () => BigInt(pak.length), p_read(o, p, n) { mem(); o = Number(o); H8.set(pak.subarray(o, o + (n >>> 0)), p >>> 0); },
    getentropy(p, n) { mem(); crypto.getRandomValues(H8.subarray(p >>> 0, (p >>> 0) + n)); return 0; }, open: () => -1, openat: () => -1, close: () => 0, read: () => -1n, fstat: () => -1, lstat: () => -1, fstatat: () => -1, fcntl: () => -1, fsync: () => -1, fchmod: () => -1, rename: () => -1, unlinkat: () => -1,
  };
  const ZERO64 = /^(c_import_msg|c_dir|g_calls|g_tris|h_len|h_bytes)$/;
  let dbg = false; const seen = new Map(); const check = () => { const e = gl.getError(); if (e) { const k = `GL ${e.toString(16)} in ${progs[cur] && progs[cur].name} target ${bound}`; seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) === 1) { say(k); errs.add(k); } } };
  let rname = ''; const info = () => rname + ' | WebGL 2';

  /// Creates the graphics context. Answers a sentence for the person when this browser cannot run Skyline.
  function open(canvas, debug) {
    cv = canvas; dbg = debug; gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: debug });
    if (!gl) return 'This browser has no WebGL 2. Turn on hardware acceleration, or use a current Chrome, Edge, Firefox or Safari.';
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return 'This graphics card cannot draw to high-range textures, which Skyline needs.';
    gl.getExtension('OES_texture_float_linear'); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) maxan = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    const cc = gl.getExtension('EXT_clip_control'); if (cc) { cc.clipControlEXT(cc.LOWER_LEFT_EXT, cc.ZERO_TO_ONE_EXT); clip = true; } maxUnits = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
    const ri = gl.getExtension('WEBGL_debug_renderer_info'); rname = gl.getParameter(ri ? ri.UNMASKED_RENDERER_WEBGL : gl.RENDERER); say(info() + (clip ? '' : ' | no clip control')); say(`max texture ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}, units ${gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)}, varyings ${gl.getParameter(gl.MAX_VARYING_VECTORS)}`);
    gl.depthFunc(gl.GEQUAL); gl.clearDepth(0); gl.enable(gl.DEPTH_TEST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1); input(); return '';
  }
  // ---- the pack arrives in blocks: what the menu needs, one per aircraft, what a flight needs ----
  let parts = {}, files = {}, load = null; const have = new Set(), busy = new Map();
  const partOf = n => n === 'm/' ? 'land' : n.startsWith('a/') ? 'ac-' + n.slice(2).split(/[.-]/)[0] : 'core';
  /// Whether a file or group can be used; asks for it when it is missing.
  function ready(n) { if (n === 's/') return shaded; const k = partOf(n); if (have.has(k)) return true; get(k).catch(() => {}); return false; }
  function get(k) {
    if (have.has(k)) return Promise.resolve(); if (busy.has(k)) return busy.get(k); const [a, b] = parts[k];
    const p = load(k).then(d => { if (d.length !== b - a) throw new Error(`${k}: ${d.length} of ${b - a} bytes`); pak.set(d, a); have.add(k); busy.delete(k); }).catch(e => { say(`part ${k}: ${e.message}`); setTimeout(() => busy.delete(k), 2500); throw e; }); busy.set(k, p); return p;
  }
  function pack(m, fetcher) { pak = new Uint8Array(m.size); parts = m.parts; load = fetcher; }
  // The studio's shaders come first. The rest follow while the person chooses.
  const FIRST = 'skyview aerial skydome envmap ocean ao aoblur cloud cloudeq cloudsh cloudt sunvis flare combine taa rays bdown bup meter dof final ero1 ero2 noise3 weather blit ac depth ui salt glow prop flat hudglass fx rain snow lights'.split(' '); let shaded = false;
  async function shaders(tell) {
    const dv = new DataView(pak.buffer), n = dv.getUint32(8, true), ix = td.decode(pak.subarray(16, 16 + n)); for (const l of ix.split('\n')) { const q = l.trim().split(' '); if (q.length === 3) files[q[0]] = [16 + n + +q[1], +q[2]]; }
    const txt = k => td.decode(pak.subarray(files[k][0], files[k][0] + files[k][1])), all = Object.keys(files).filter(k => /^s\/.*\.fs$/.test(k)).map(k => k.slice(2, -3)), par = gl.getExtension('KHR_parallel_shader_compile');
    const nap = t => new Promise(r => setTimeout(r, t)); let gap = 0;
    const run = async (names, tell) => { let i = 0; const L = []; for (const k of names) { L.push(start(k, txt(`s/${k}.vs`), txt(`s/${k}.fs`))); if (!par) { gl.getProgramParameter(L[L.length - 1].p, gl.LINK_STATUS); tell(++i / names.length); } if (gap || i % 4 === 0) await nap(gap); }
      if (par) for (;;) { const d = L.filter(o => gl.getProgramParameter(o.p, par.COMPLETION_STATUS_KHR)).length; tell(d / names.length); if (d === names.length) break; await nap(30); } };
    await run(FIRST.filter(k => all.includes(k)), tell); return () => { gap = 16; run(all.filter(k => !built.has(k)), () => {}).then(() => { shaded = true; say('all shaders ready'); }); };
  }
  async function boot(wasm) {
    const m = await WebAssembly.compile(wasm), imp = {}; for (const q of WebAssembly.Module.imports(m)) (imp[q.module] ??= {})[q.name] = env[q.name] || (ZERO64.test(q.name) ? () => 0n : () => 0);
    ex = (await WebAssembly.instantiate(m, imp)).exports; if (ex.__wasm_call_ctors) ex.__wasm_call_ctors(); return ex;
  }
  const sync = (() => { const b = new Uint8Array(4); return () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); if (bound) gl.bindFramebuffer(gl.FRAMEBUFFER, rts[bound].f); }; })();
  return { phone, chars, open, pack, get, ready, shaders, boot, sync, press, lift, stick, wake, log, errs, say, seen, config: () => store.get(), get gl() { return gl; }, get clip() { return clip; }, set radio(f) { radio = f; }, size };
})();
