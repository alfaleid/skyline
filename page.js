// Page around the game: loading, the frame loop, touch controls and messages.
{
  const $ = i => document.getElementById(i), H = SkyHost, q = new URLSearchParams(location.search), msg = $('msg');
  // The loading bar is a runway: its lights come on from the near end as things arrive.
  const N = 14; let lit = 0;
  const lights = () => { const s = $('rw'), w = innerWidth, h = innerHeight, hz = h * .617, m = w / 2, half = Math.min(w * .62, h * .75); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    let o = `<path d="M${m - half * .8} ${h}L${m - 5} ${hz}L${m + 5} ${hz}L${m + half * .8} ${h}Z" fill="#23262e"/>`; for (let i = 0; i < N; i++) { const z = 1 / (1 + i * .55), y = hz + (h - hz) * z * .96, on = i < lit * N; for (const k of [-1, 1]) o += `<circle cx="${m + k * (5 + (half * .8 - 5) * z * .97)}" cy="${y}" r="${1.2 + 5 * z}" fill="${on ? '#ffe2a8' : '#4a4d57'}"/>`; if (i) o += `<path d="M${m - 7 * z} ${y}L${m + 7 * z} ${y}L${m + 6 * z} ${y - 26 * z * z}L${m - 6 * z} ${y - 26 * z * z}Z" fill="#c9c5ba" opacity=".7"/>`; } s.innerHTML = o; };
  const tell = (t, k) => { msg.textContent = t; if (k !== undefined && (k * N | 0) !== (lit * N | 0) | k >= 1) { lit = k; lights(); } else if (k !== undefined) lit = k; };
  addEventListener('resize', () => { if (!$('load').classList.contains('gone')) lights(); }); lights();
  const stop = t => { $('load').classList.remove('gone'); tell(t, 0); $('again').hidden = false; $('touch').hidden = true; }; $('again').onclick = () => location.reload();

  const b64 = s => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s); const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
  // Files come as text inside Skyline.html, or one by one from the page's folder. `sum` holds the bytes the first screen waits for.
  const M = window.SKY_PACK, got = {}, sum = {};
  async function part(name) {
    const e = document.getElementById('data-' + name); if (e) { await new Promise(r => setTimeout(r)); const o = b64(e.textContent.trim()); e.remove(); return o; }
    const r = await fetch(M.v ? `${name}?v=${M.v}` : name); if (!r.ok) throw new Error(`${name}: ${r.status}`); const rd = r.body.getReader(), L = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; L.push(value); n += value.length; got[name] = n; if (sum[name]) { const all = Object.values(sum).reduce((a, b) => a + b, 0), have = Object.keys(sum).reduce((a, k) => a + (got[k] || 0), 0); tell(`Loading, ${(have / 1e6).toFixed(1)} of ${(all / 1e6).toFixed(1)} MB`, Math.min(.6, .6 * have / all)); } }
    const o = new Uint8Array(n); let k = 0; for (const c of L) { o.set(c, k); k += c.length; } return o;
  }
  const rest = () => new Promise(r => setTimeout(r, 20));

  // ---- touch ----
  const coarse = matchMedia('(pointer:coarse)').matches || q.has('touch'); let flying = false, show = () => {};
  if (coarse) {
    const tap = k => { H.press(k); setTimeout(() => H.lift(k), 60); }, lim = v => Math.max(-1, Math.min(1, v));
    // follows one finger on an element, from touch to lift
    const track = (e, on, off) => { e.onpointerdown = v => { v.preventDefault(); e.setPointerCapture(v.pointerId); H.wake(); on(v, e.getBoundingClientRect()); }; e.onpointermove = v => { if (e.hasPointerCapture(v.pointerId)) on(v, e.getBoundingClientRect()); }; e.onpointerup = e.onpointercancel = off; };
    const s = $('stick'), knob = s.firstElementChild; track(s, (e, r) => { const R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .75), y = (e.clientY - r.top - R) / (R * .75); const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; H.stick.x = x; H.stick.y = -y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; }, () => { H.stick.x = H.stick.y = 0; knob.style.transform = ''; });
    const d = $('rud'), dk = d.firstElementChild; track(d, (e, r) => { const x = lim((e.clientX - r.left - r.width / 2) / (r.width * .36)); H.stick.yaw = x; dk.style.transform = `translateX(${x * 48}px)`; }, () => { H.stick.yaw = 0; dk.style.transform = ''; });
    const t = $('thr'), lever = t.querySelector('i'), read = t.querySelector('.r'); const level = v => { lever.style.bottom = `calc(16px + (100% - 54px) * ${v})`; read.textContent = Math.round(v * 100) + '%'; };
    track(t, (e, r) => { const v = Math.max(0, Math.min(1, (r.bottom - 16 - e.clientY) / (r.height - 54))); H.stick.thr = v; level(v); }, () => { H.stick.thr = -1; });
    const B = {}, key = (box, id, html, k, hold) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.innerHTML = html; b.onpointerdown = e => { e.preventDefault(); H.wake(); if (typeof k === 'function') return k(b); if (hold) { b.setPointerCapture(e.pointerId); H.press(k); } else tap(k); }; if (hold) b.onpointerup = b.onpointercancel = () => H.lift(k); $(box).append(b); B[id] = b; };
    const icon = (d, w = 24) => `<svg width="${w}" height="22" viewBox="0 0 ${w} 22" aria-hidden="true">${d}</svg>`;
    key('left', 'menu', icon('<path d="M12 2.5v17M12 6.2c.3-2 .7-3.4 0-3.7-.7.3-.3 1.7 0 3.7M3 12.5l9-4 9 4M8.5 18.5l3.5-1.5 3.5 1.5"/>') + 'Menu', 80);
    key('left', 'map', icon('<path d="M2.5 5l6-2.5 7 2.5 6-2.5v14l-6 2.5-7-2.5-6 2.5zM8.5 2.5v14M15.5 5v14"/><path d="M4.5 13.5c3-4 5 1 8.5-3 1.5-1.7 3-2.5 6-2" stroke-dasharray="1.5 2.6"/>') + 'Map', 77);
    key('left', 'view', icon('<path d="M2 11c3-4.8 6.3-7 10-7s7 2.2 10 7c-3 4.8-6.3 7-10 7s-7-2.2-10-7z"/><circle cx="12" cy="11" r="3.2"/><path d="M12 1v1.5M12 19.5V21"/>') + 'View', 67);
    key('right', 'ap', '<i></i><span>Autopilot</span>', 85);
    key('right', 'more-b', icon('<circle cx="6.5" cy="14.5" r="3.5"/><path d="M5.5 11.5L4 3h4l-1 8.5M14.5 5h7M14.5 11h7M14.5 17h7"/>') + 'Switches', b => { const m = $('more'); m.hidden = !m.hidden; b.classList.toggle('on', !m.hidden); });
    key('keys', 'gear', '<span class="cap">Gear</span><span class="well"></span><span class="l"><b></b><b></b><b></b></span><span class="t"></span><span class="w"></span>', 71);
    key('keys', 'brake', icon('<path d="M3 3.5l9-1v15l-7.5 1zM27 3.5l-9-1v15l7.5 1z"/><path d="M4.2 8l7.8-.8M4.6 12.8l7.4-.7M25.8 8l-7.8-.8M25.4 12.8l-7.4-.7"/>', 30) + 'Brakes', 66, true);
    const bat = '<i class="bat"></i>';
    key('more', 'spoil', 'Speed brakes' + bat, 84); key('more', 'light', 'Landing lights' + bat, 76); key('more', 'rudder', 'Rudder bar' + bat, b => { $('rud').hidden = !$('rud').hidden; b.classList.toggle('on', !$('rud').hidden); });
    key('more', 'boost', 'Boost<b></b><i class="dial"></i>', 88); key('more', 'hud', 'Less on screen' + icon('<path d="M3 4h18v14H3zM7 9h4M7 13h10"/>'), 72); key('more', 'winch', 'Winch launch' + icon('<circle cx="5" cy="17" r="3"/><path d="M7 15L20 4M14.5 4H20v5.5"/>'), 74); key('more', 'again', 'Start again' + icon('<path d="M5 8.5A8 8 0 1 1 4 12M5 3v5.5h5.5"/>'), 82);
    // the flap lever clicks into its stops; each stop passed is one press of the flap key
    const fl = $('flap'), fh = fl.querySelector('.h'), fo = fl.querySelector('ol'); let stops = 0, at = 0, held = false;
    const flap = i => { at = i; const k = stops > 1 ? i / (stops - 1) : 0; fh.style.top = `calc(30px + (100% - 42px) * ${k})`; [...fo.children].forEach((e, j) => e.classList.toggle('at', j === i)); fl.setAttribute('aria-valuenow', i); };
    track(fl, (e, r) => { held = true; const i = Math.max(0, Math.min(stops - 1, Math.round((e.clientY - r.top - 30) / (r.height - 42) * (stops - 1)))); while (at < i) { tap(70); flap(at + 1); } while (at > i) { tap(86); flap(at - 1); } }, () => { held = false; last = -1; });
    // the controls follow the game: one packed number, see App.touch_state
    let last = -1; const PW = [1, 2, 5, 10, 100, 1e5]; show = n => { if (n === last) return; last = n; const f = i => (n >> i & 1) === 1, pos = n >> 9 & 7, steps = n >> 12 & 7;
      B.ap.classList.toggle('on', f(3)); B.gear.hidden = !f(1); B.gear.classList.toggle('on', f(2)); B.gear.lastElementChild.previousElementSibling.textContent = f(2) ? 'Down' : 'Up'; B.gear.setAttribute('aria-label', f(2) ? 'Gear is down' : 'Gear is up');
      fl.hidden = steps < 2; if (steps !== stops) { stops = steps; fo.innerHTML = Array.from({ length: steps }, (_, i) => `<li style="top:${i / Math.max(1, steps - 1) * 100}%">${i === 0 ? 'Up' : i === steps - 1 ? 'Full' : i}</li>`).join(''); flap(pos); } else if (!held && pos !== at) flap(pos);
      B.spoil.hidden = !f(4); B.spoil.classList.toggle('on', f(5)); B.winch.hidden = !f(7); t.hidden = f(7); B.light.classList.toggle('on', f(8)); B.boost.hidden = f(7); const p = n >> 15 & 7; B.boost.children[0].textContent = '\u00d7' + (PW[p] || 1).toLocaleString('en'); B.boost.children[1].style.rotate = (p - 2.5) * 52 + 'deg';
      if (H.stick.thr < 0) level((n >> 18 & 127) / 100); };
  }
  // typing a place: a phone shows its keyboard only for a real field
  const form = $('type'), place = $('place'); form.onsubmit = e => { e.preventDefault(); H.wake(); for (let i = 0; i < 60; i++) tapKey(8); H.chars.push(...[...place.value.slice(0, 58)].map(c => c.codePointAt(0))); place.blur(); form.hidden = true; form.dataset.sent = 1; setTimeout(() => { tapKey(13); form.dataset.sent = ''; }, 250); }; const tapKey = k => { H.press(k); H.lift(k); };
  H.radio = id => { $('ratc').href = 'https://www.liveatc.net/search/?icao=' + id; $('ratc').textContent = 'Open live radio for ' + id; $('radio').hidden = false; return 1; }; $('rno').onclick = $('ratc').onclick = () => { $('radio').hidden = true; };
  addEventListener('beforeunload', e => { if (flying) { e.preventDefault(); e.returnValue = ''; } }); // Ctrl+W closes a tab, and Ctrl and W are both flying keys

  (async () => {
    try {
      const why = H.open($('view'), q.has('debug')); if (why) { stop(why); $('again').hidden = true; return; }
      // only the menu's own files and the aircraft flown last; the others when they are picked
      const IDS = ['sparrow', 'viper', 'corvid', 'falcon', 'zephyr', 'tempest', 'a320', 'a350', 'a380'], mine = 'ac-' + IDS[Math.min(8, +(/^craft=(\d)/m.exec(H.config()) || [0, 0])[1])], size = k => M.parts[k][1] - M.parts[k][0];
      sum['sky.wasm'] = M.wasm; for (const k of ['core', mine]) sum[k + '.bin'] = size(k); H.pack(M, k => part(k + '.bin'));
      const [wasm, more] = await Promise.all([part('sky.wasm'), H.get('core').then(() => H.shaders(k => tell('Preparing graphics', .6 + .3 * k))), H.get(mine)]);
      tell('Almost there', .95); await rest(); const ex = await H.boot(wasm); const h = ex.sky_boot(); tell('Ready', 1); $('view').focus();
      let bad = 0; const sky = window.sky = { ex, h, state: 0, frames: 0 };
      const frame = () => {
        let r = 0; try { const t0 = performance.now(); do { r = ex.sky_tick(h); sky.frames++; if (r > 0 && r & 2) H.sync(); } while (r > 0 && r & 2 && performance.now() - t0 < 60); } catch (e) { H.say('stopped: ' + (e.stack || e)); flying = false; stop('Skyline stopped by itself. ' + (e.message || '')); return; }
        sky.state = r; if (r < 0) { stop('Skyline lost its place.'); return; } if (sky.frames > 2 && more) { $('load').classList.add('gone'); if (sky.frames === 12) { more(); H.get('land').catch(() => {}); } }
        const s = r >> 4; flying = s === 1; H.stick.on = coarse; if (coarse) { const n = flying ? ex.sky_touch(h) : 0, off = !flying || (n & 65) > 0; if ($('touch').hidden !== off) { $('touch').hidden = off; if (off) { H.stick.x = H.stick.y = H.stick.yaw = 0; H.stick.thr = -1; } } if (!off) show(n); const ty = (r & 4) > 0 && !form.dataset.sent; if (form.hidden === ty) { form.hidden = !ty; if (ty) { place.value = ''; place.focus(); } } }
        if (r & 1) { flying = false; stop('Thanks for flying.'); return; } requestAnimationFrame(frame); };
      $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); flying = false; stop('The graphics driver reset. Your settings are kept.'); }); requestAnimationFrame(frame);
    } catch (e) { H.say('failed: ' + (e.stack || e)); stop('Skyline could not start. ' + e.message); }
  })();
}
