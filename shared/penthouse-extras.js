/* Penthouse extras: the playful layer on top of the room.
 *   - Fogged glass: condensation gathers low on the panes. Press W (or the Wipe
 *     key) and drag on the glass to wipe it clear; the rain slowly fogs it again.
 *   - The holographic whale answers when hailed (click it, or H).
 *   - Flying traffic: click a spinner to follow it (F); P sets off the police
 *     chase. The view only tracks what can be seen through the glass, so it
 *     never parks on a wall; pressing the same key again lets go.
 *   - The desk keyboard mirrors real keystrokes (wired in penthouse-scene.js).
 *   - A turntable plays the domain owner's Now Playing list (M).
 * The scene calls patchGlass() while loading and attach(ctx) once the room,
 * city and controls exist; everything here is optional and fails soft.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ glass */
  // Inner glass faces (world units): back wall at z=-8, side walls at x=±14.
  const WALL = { xMin: -14, xMax: 14, zBack: -8, zFront: 8.74, yMin: .12, yMax: 12.68 };
  const SIDE = WALL.zFront - WALL.zBack, BACK = WALL.xMax - WALL.xMin, SPAN = SIDE * 2 + BACK;
  const MASK_W = 1024, MASK_H = 216;
  let mask = null, maskCtx = null, maskTex = null;
  const fogUniforms = { uWipe: { value: null }, uFog: { value: .55 } };
  function ensureMask(T) {
    if (mask) return;
    mask = document.createElement('canvas'); mask.width = MASK_W; mask.height = MASK_H;
    maskCtx = mask.getContext('2d'); maskCtx.fillStyle = '#000'; maskCtx.fillRect(0, 0, MASK_W, MASK_H);
    maskTex = new T.CanvasTexture(mask); maskTex.minFilter = T.LinearFilter; maskTex.generateMipmaps = false;
    fogUniforms.uWipe.value = maskTex;
  }
  // Unroll the three glass walls into one strip: left wall, back wall, right wall.
  function wallCoord(p) {
    const dl = Math.abs(p.x - WALL.xMin), dr = Math.abs(p.x - WALL.xMax), db = Math.abs(p.z - WALL.zBack);
    const s = db <= Math.min(dl, dr) ? SIDE + (p.x - WALL.xMin) : dl < dr ? WALL.zFront - p.z : SIDE + BACK + (p.z - WALL.zBack);
    return [s / SPAN, (p.y - WALL.yMin) / (WALL.yMax - WALL.yMin)];
  }
  const f = n => n.toFixed(3);
  function patchGlass(T, material) {
    if (!material || material.userData.fogWipe) return;
    ensureMask(T); material.userData.fogWipe = true;
    const previous = material.onBeforeCompile, key = material.customProgramCacheKey;
    material.onBeforeCompile = function (shader, renderer) {
      if (previous) previous.call(this, shader, renderer);
      shader.uniforms.uWipe = fogUniforms.uWipe; shader.uniforms.uFog = fogUniforms.uFog;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFogWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFogWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vFogWorld; uniform sampler2D uWipe; uniform float uFog;
float fogHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
float fogNoise(vec2 p){ vec2 i = floor(p), q = fract(p); q = q*q*(3.-2.*q);
  return mix(mix(fogHash(i), fogHash(i+vec2(1.,0.)), q.x), mix(fogHash(i+vec2(0.,1.)), fogHash(i+vec2(1.,1.)), q.x), q.y); }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
{
  vec3 p = vFogWorld;
  float dl = abs(p.x - (${f(WALL.xMin)})), dr = abs(p.x - ${f(WALL.xMax)}), db = abs(p.z - (${f(WALL.zBack)}));
  float s = db <= min(dl, dr) ? ${f(SIDE)} + (p.x - (${f(WALL.xMin)})) : (dl < dr ? ${f(WALL.zFront)} - p.z : ${f(SIDE + BACK)} + (p.z - (${f(WALL.zBack)})));
  vec2 w = vec2(s / ${f(SPAN)}, (p.y - ${f(WALL.yMin)}) / ${f(WALL.yMax - WALL.yMin)});
  float cleared = texture2D(uWipe, w).r;
  float grain = fogNoise(vec2(s, p.y) * 1.6) * .6 + fogNoise(vec2(s, p.y) * 6.1) * .4;
  float band = smoothstep(.72, .0, w.y);
  float fogged = uFog * band * (.6 + .4 * grain) * (1. - cleared);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.16, .19, .21), fogged * .85);
  gl_FragColor.a = gl_FragColor.a + (1. - gl_FragColor.a) * fogged * .62;
}`);
    };
    material.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|fog-wipe'; };
    material.needsUpdate = true;
  }

  /* --------------------------------------------------------------- helpers */
  function el(tag, cls, html) { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function keycap(key, label, cls, attrs) {
    return `<button type="button" class="kc ${cls || ''}" ${attrs || ''}><span class="kc-key">${esc(key)}</span><span class="kc-label">${esc(label)}</span></button>`;
  }
  function canvasTex(T, w, h, draw, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); if (srgb) t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }

  function attach(ctx) {
    const T = ctx.T, { scene, camera, controls, city } = ctx;
    const audio = window.PenthouseAudio || null;
    const group = new T.Group(); group.name = 'Penthouse extras'; scene.add(group);
    const disposables = [];
    const own = x => { disposables.push(x); return x; };
    const state = { wipe: false, deck: false, focus: null, status: '' };
    const raycaster = new T.Raycaster(), ndc = new T.Vector2(), v = new T.Vector3(), v2 = new T.Vector3();
    const statusEl = document.getElementById('room-status');
    const timers = [];

    function setStatus(text) {
      state.status = text || '';
      if (statusEl) statusEl.textContent = state.status || defaultStatus();
    }
    function defaultStatus() {
      const d = new Date(), hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
      return `PH 88 · ${ctx.owner.short.toUpperCase()} · ${hh}:${mm}`;
    }
    timers.push(setInterval(() => { if (!state.status) setStatus(''); }, 15000));
    setStatus('');
    function pressed(id, on) { const b = document.getElementById(id); if (b) b.setAttribute('aria-pressed', String(!!on)); }
    function toScreen(world, out) {
      v2.copy(world).project(camera);
      out.x = (v2.x + 1) / 2 * innerWidth; out.y = (1 - v2.y) / 2 * innerHeight; out.z = v2.z;
      return out;
    }

    /* ---------------------------------------------------- camera focus */
    // Turn (and optionally zoom) the view toward something outside, then hand
    // control back after `seconds`, on any drag, or when a preset flight starts.
    function baseFov() { return ctx.baseFov(); }
    function focusOn(source, opts = {}) {
      endFocus(false);
      const reduced = ctx.reduced();
      const point = typeof source === 'function' ? source : () => source;
      // Reduced motion: turn once toward the target instead of tracking it.
      const fixed = reduced ? point(new T.Vector3()).clone() : null;
      controls.focus(fixed || (out => point(out)));
      state.focus = { kind: opts.kind || '', until: performance.now() + (opts.seconds || 6) * 1000, fov: opts.fov || baseFov() * .62, label: opts.label || '', onEnd: opts.onEnd };
      if (opts.label) setStatus(opts.label);
    }
    function endFocus(silent) {
      if (!state.focus) return;
      const done = state.focus; state.focus = null; controls.focus(null);
      if (!silent && done.label && state.status === done.label) setStatus('');
      done.onEnd?.();
    }
    function updateFocus(dt) {
      if (state.focus && (ctx.isFlying() || ctx.isInComputer() || !controls.isFocused() || performance.now() > state.focus.until)) {
        endFocus(false);
        if (ctx.isFlying()) { camera.fov = baseFov(); camera.updateProjectionMatrix(); }
      }
      const goal = state.focus ? state.focus.fov : baseFov();
      if (Math.abs(camera.fov - goal) > .01) {
        camera.fov += (goal - camera.fov) * (1 - Math.exp(-dt * (ctx.reduced() ? 60 : 3.2)));
        if (Math.abs(camera.fov - goal) < .02) camera.fov = goal;
        camera.updateProjectionMatrix();
      }
    }

    /* ---------------------------------------------------- glass wiping */
    const glassMeshes = [];
    ctx.roomModel.traverse(o => { if (o.isMesh && o.name.startsWith('GLASS_')) glassMeshes.push(o); });
    let wiping = null, wipeIdle = 999, fogGoal = .55;
    function setWipe(on) {
      state.wipe = !!on; pressed('wipe-toggle', state.wipe);
      // Breathing on the glass: the panes fog up more while wipe mode is on.
      fogGoal = state.wipe ? 1 : .55;
      ctx.renderer.domElement.classList.toggle('wipe-mode', state.wipe);
      setStatus(state.wipe ? 'WIPE · drag on the glass · W to stop' : '');
    }
    function glassPoint(e) {
      ndc.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); raycaster.setFromCamera(ndc, camera);
      const first = raycaster.intersectObjects([ctx.roomModel, group], true)[0];
      return first && first.object.name.startsWith('GLASS_') ? first.point : null;
    }
    function stroke(a, b) {
      const [u0, v0] = wallCoord(a), [u1, v1] = wallCoord(b);
      maskCtx.globalCompositeOperation = 'lighter';
      maskCtx.strokeStyle = 'rgba(255,255,255,.75)'; maskCtx.lineCap = 'round'; maskCtx.lineJoin = 'round';
      maskCtx.lineWidth = 15; maskCtx.shadowColor = '#fff'; maskCtx.shadowBlur = 8;
      maskCtx.beginPath(); maskCtx.moveTo(u0 * MASK_W, (1 - v0) * MASK_H); maskCtx.lineTo(u1 * MASK_W + .01, (1 - v1) * MASK_H); maskCtx.stroke();
      maskCtx.shadowBlur = 0; maskCtx.globalCompositeOperation = 'source-over';
      maskTex.needsUpdate = true; wipeIdle = 0;
    }
    function onWipeDown(e) {
      if (!state.wipe || e.button !== 0 || e.target !== ctx.renderer.domElement || ctx.isInComputer()) return;
      const p = glassPoint(e); if (!p) return;
      e.stopImmediatePropagation(); e.preventDefault();
      wiping = { id: e.pointerId, last: p.clone() }; stroke(p, p); audio?.wipe(true);
    }
    function onWipeMove(e) {
      if (!wiping || e.pointerId !== wiping.id) return;
      e.stopImmediatePropagation();
      const p = glassPoint(e); if (!p) return;
      if (p.distanceTo(wiping.last) > .05) { stroke(wiping.last, p); wiping.last.copy(p); audio?.wipe(true); }
    }
    function onWipeUp(e) { if (wiping && e.pointerId === wiping.id) { wiping = null; audio?.wipe(false); } }
    ctx.on(window, 'pointerdown', onWipeDown, true);
    ctx.on(window, 'pointermove', onWipeMove, true);
    ctx.on(window, 'pointerup', onWipeUp, true);
    ctx.on(window, 'pointercancel', onWipeUp, true);
    // The rain slowly re-fogs wiped glass (about 25 s to fade).
    timers.push(setInterval(() => {
      if (!maskCtx || wipeIdle > 140) return;
      wipeIdle++;
      maskCtx.fillStyle = wipeIdle > 140 ? '#000' : 'rgba(0,0,0,.035)';
      maskCtx.fillRect(0, 0, MASK_W, MASK_H); maskTex.needsUpdate = true;
    }, 180));

    /* ---------------------------------------------------- line of sight */
    // A tracked target only counts while it can be seen through the glass and
    // inside the look limits; otherwise the clamped view would stare at a wall
    // or a column. Trackers hold the last clear point instead.
    const roomParts = [];
    ctx.roomModel.traverse(o => { if (o.isMesh) roomParts.push(o); });
    const losRay = new T.Raycaster(), losDir = new T.Vector3();
    function seenThroughGlass(point) {
      losDir.subVectors(point, camera.position); const len = losDir.length(); if (len < .01) return false; losDir.divideScalar(len);
      const lim = controls.limits;
      if (lim) {
        const yaw = Math.atan2(-losDir.x, -losDir.z), pitch = Math.asin(Math.max(-1, Math.min(1, losDir.y)));
        if (yaw < lim.yaw[0] + .05 || yaw > lim.yaw[1] - .05 || pitch < lim.pitch[0] + .04 || pitch > lim.pitch[1] - .04) return false;
      }
      losRay.set(camera.position, losDir); losRay.far = len;
      const hit = losRay.intersectObjects(roomParts, false)[0];
      return !hit || hit.object.name.startsWith('GLASS_');
    }
    // candidates(): point getters in order of preference. Re-checks sight a few
    // times a second, holds the last clear point while nothing is visible, and
    // gives up (ending the focus) after `giveUp` ms with nothing to show.
    function tracker(candidates, giveUp) {
      const last = new T.Vector3(), tmp = new T.Vector3();
      let have = false, pick = -1, nextCheck = 0, hiddenSince = 0;
      return out => {
        const now = performance.now(), list = candidates();
        if (now >= nextCheck) {
          nextCheck = now + 120; pick = -1;
          for (let i = 0; i < list.length; i++) { const p = list[i](tmp); if (p && seenThroughGlass(p)) { pick = i; break; } }
        }
        const p = pick >= 0 && pick < list.length ? list[pick](tmp) : null;
        if (p) { last.copy(p); have = true; hiddenSince = 0; return out.copy(last); }
        if (!hiddenSince) hiddenSince = now;
        if (now - hiddenSince > giveUp) return null;
        return have ? out.copy(last) : (camera.getWorldDirection(out).multiplyScalar(40).add(camera.position));
      };
    }

    /* ---------------------------------------------------- whale */
    const whale = city.whale;
    function whalePoint(out) { const a = whale?.getAnimal?.(); if (!a) return null; return a.getWorldPosition(out); }
    function hailWhale() {
      if (!whale) return;
      if (state.focus?.kind === 'whale') { endFocus(false); return; }
      whale.react(); audio?.whaleCall();
      focusOn(tracker(() => [whalePoint], 2500), { kind: 'whale', seconds: 7, fov: baseFov() * .72, label: 'KUJIRA · the whale heard you' });
    }

    /* ---------------------------------------------------- traffic */
    const traffic = city.traffic;
    function carPoint(index) {
      return out => { const car = traffic?.getCars?.()[index]; if (!car?.position) return null; return traffic.group.localToWorld(out.copy(car.position)); };
    }
    function followCar(index) {
      const car = traffic?.getCars?.()[index]; if (!car) return;
      const name = car.police ? 'PURSUIT UNIT' : 'SPINNER ' + String(index + 1).padStart(2, '0');
      audio?.whoosh(0, 1);
      // Let go once the spinner has been out of sight (behind a wall) for a moment.
      const point = carPoint(index);
      focusOn(tracker(() => [point], 1200), { kind: 'car', seconds: 8, fov: baseFov() * .45, label: 'FOLLOWING · ' + name });
    }
    // The chase runs on its own clock; the camera rides along with whichever
    // car of the pursuit lane is in view (the police first), never a wall.
    let chase = null;
    function chaseCandidates() {
      const cars = (traffic.getCars() || []).filter(c => c.route === 0 && c.position);
      cars.sort((a, b) => (b.police - a.police));
      return cars.map(c => carPoint(c.index));
    }
    function startChase() {
      if (!traffic?.chase) return;
      if (chase) { stopChase(); return; }
      traffic.chase(10);
      chase = { until: performance.now() + 10000, siren: audio?.siren(9) || null };
      pressed('chase-start', true);
      focusOn(tracker(chaseCandidates, 4000), { kind: 'chase', seconds: 10, fov: baseFov() * .5, label: 'PURSUIT · lane 0 · stay clear' });
    }
    function stopChase() {
      if (!chase) return false;
      const c = chase; chase = null;
      traffic?.chase?.(0); c.siren?.(); pressed('chase-start', false);
      if (state.focus?.kind === 'chase') endFocus(false);
      return true;
    }
    function nearestCar(x, y, radius) {
      let best = null, bestD = radius; const out = {};
      (traffic?.getCars?.() || []).forEach(car => {
        if (!car.position) return;
        toScreen(traffic.group.localToWorld(v.copy(car.position)), out);
        if (out.z > 1) return;
        const d = Math.hypot(out.x - x, out.y - y); if (d < bestD) { bestD = d; best = car; }
      });
      return best;
    }

    /* ---------------------------------------------------- personal objects */
    function std(color, rough, metal, extra) { return own(new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal || 0 }, extra || {}))); }
    function mesh(geometry, material, parent, pos, rot) {
      const m = new T.Mesh(own(geometry), material); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    }
    // Turntable on the free end of the desk.
    const tt = new T.Group(); tt.name = 'Turntable'; tt.position.set(-.5, 3.0, -.62); tt.rotation.y = .34;
    mesh(new T.BoxGeometry(1.5, .2, 1.15), std(0x3b2617, .5, 0), tt, [0, .1, 0]);
    mesh(new T.BoxGeometry(1.46, .02, 1.11), std(0x24262a, .4, .6), tt, [0, .21, 0]);
    mesh(new T.CylinderGeometry(.53, .53, .05, 56), std(0x9aa0a6, .32, .85), tt, [-.18, .245, 0]);
    const disc = new T.Group(); disc.position.set(-.18, .277, 0); tt.add(disc);
    let labelTrack = -1;
    const labelCanvas = document.createElement('canvas'); labelCanvas.width = labelCanvas.height = 512;
    const recordTex = own(new T.CanvasTexture(labelCanvas)); recordTex.encoding = T.sRGBEncoding; recordTex.anisotropy = 8;
    function drawRecord(track) {
      const x = labelCanvas.getContext('2d'), c = 256;
      x.fillStyle = '#0b0b0c'; x.fillRect(0, 0, 512, 512);
      for (let r = 250; r > 96; r -= 2.2) { x.strokeStyle = `rgba(255,255,255,${.025 + (r % 9 < 2 ? .03 : 0)})`; x.lineWidth = 1; x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.stroke(); }
      const g = x.createRadialGradient(c, c, 10, c, c, 96); g.addColorStop(0, '#f2c46b'); g.addColorStop(1, '#d9862b'); x.fillStyle = g; x.beginPath(); x.arc(c, c, 92, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#1b1208'; x.textAlign = 'center'; x.font = '600 20px "Hiragino Sans", "Noto Sans", Helvetica, sans-serif';
      x.fillText((track?.title || 'SIDE A').slice(0, 18), c, c - 30); x.font = '13px Helvetica, Arial, sans-serif'; x.fillText((track?.artist || '').slice(0, 26), c, c + 44);
      x.fillStyle = '#0b0b0c'; x.beginPath(); x.arc(c, c, 6, 0, Math.PI * 2); x.fill();
      recordTex.needsUpdate = true;
    }
    drawRecord(null);
    const vinylTop = std(0xffffff, .28, .1, { map: recordTex }), vinylEdge = std(0x0b0b0c, .3, .1);
    mesh(new T.CylinderGeometry(.5, .5, .012, 64), [vinylEdge, vinylTop, vinylEdge], disc);
    mesh(new T.CylinderGeometry(.012, .012, .06, 10), std(0xc9ccd0, .3, .9), tt, [-.18, .3, 0]);
    const arm = new T.Group(); arm.position.set(.52, .27, -.38); tt.add(arm);
    mesh(new T.CylinderGeometry(.065, .075, .09, 24), std(0x2b2d31, .4, .7), arm, [0, -.02, 0]);
    mesh(new T.CylinderGeometry(.011, .011, .74, 10), std(0xc9ccd0, .3, .9), arm, [0, .045, .37], [Math.PI / 2, 0, 0]);
    mesh(new T.BoxGeometry(.06, .025, .11), std(0x1b1d21, .4, .5), arm, [-.02, .035, .76]);
    mesh(new T.BoxGeometry(.05, .05, .1), std(0x6b6f75, .35, .8), arm, [0, .05, -.1]);
    const led = mesh(new T.SphereGeometry(.018, 12, 8), std(0x331a00, .3, 0, { emissive: new T.Color(0xffa23a), emissiveIntensity: 0 }), tt, [.62, .2, .58]);
    [-.5, -.3].forEach(xk => mesh(new T.CylinderGeometry(.04, .04, .04, 16), std(0xb9bec4, .3, .85), tt, [xk + .9, .225, .42]));
    group.add(tt);
    ctx.hotspot(tt, 'Play a record · M', () => { if (!closeDeck()) openDeck(); });
    let armAngle = 0;

    /* ---------------------------------------------------- record deck UI */
    const crate = window.PROFILES?.[ctx.owner.key]?.nowPlaying || [];
    const tracks = crate.filter(t => /open\.spotify\.com\/track\/([A-Za-z0-9]+)/.test(t.url || ''));
    let track = 0, playing = false, controller = null, apiPromise = null, embedEl = null;
    const deck = el('aside', 'room-ui hud-panel record-deck'); deck.id = 'record-deck'; deck.hidden = true; document.body.append(deck);
    deck.innerHTML = `
      <header class="hud-head"><span class="vfd" id="deck-side">SIDE A</span><span class="hud-kicker">${esc(ctx.owner.short)}’s records</span></header>
      <p class="deck-title vfd-text" id="deck-title"></p><p class="hud-meta" id="deck-artist"></p>
      <div class="deck-embed" id="deck-embed"></div>
      <div class="hud-actions">
        ${keycap(',', 'Prev', '', 'data-act="prev"')}
        ${keycap('↵', 'Play', 'kc-enter kc-wide', 'data-act="play"')}
        ${keycap('.', 'Next', '', 'data-act="next"')}
        ${keycap('Esc', 'Close', 'kc-esc', 'data-act="close"')}
      </div>
      <p class="hud-fine">Plays through Spotify’s player · previews without sign-in</p>`;
    embedEl = deck.querySelector('#deck-embed');
    deck.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'prev') step(-1); else if (act === 'next') step(1); else if (act === 'play') togglePlay(); else if (act === 'close') closeDeck();
    });
    function trackUri(t) { return 'spotify:track:' + t.url.match(/track\/([A-Za-z0-9]+)/)[1]; }
    function paintDeck() {
      const t = tracks[track]; if (!t) return;
      deck.querySelector('#deck-side').textContent = `SIDE A · ${String(track + 1).padStart(2, '0')}/${String(tracks.length).padStart(2, '0')}`;
      deck.querySelector('#deck-title').textContent = t.title; deck.querySelector('#deck-artist').textContent = t.artist;
      deck.querySelector('[data-act="play"] .kc-label').textContent = playing ? 'Pause' : 'Play';
      if (labelTrack !== track) { labelTrack = track; drawRecord(t); }
      setStatus(playing ? `NOW PLAYING · ${t.title} — ${t.artist}` : state.deck ? `RECORD · ${t.title}` : '');
      pressed('music-toggle', state.deck);
      audio?.setDuck(playing ? 1 : 0);
    }
    function loadApi() {
      if (apiPromise) return apiPromise;
      apiPromise = new Promise((resolve, reject) => {
        if (window.__spotifyIframeApi) { resolve(window.__spotifyIframeApi); return; }
        const timeout = setTimeout(() => reject(new Error('Spotify player timed out')), 9000);
        window.onSpotifyIframeApiReady = api => { clearTimeout(timeout); window.__spotifyIframeApi = api; resolve(api); };
        const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true;
        s.onerror = () => { clearTimeout(timeout); reject(new Error('Spotify player unavailable')); };
        document.head.append(s);
      });
      return apiPromise;
    }
    function fallbackEmbed() {
      const t = tracks[track]; if (!t) return;
      const id = t.url.match(/track\/([A-Za-z0-9]+)/)[1];
      embedEl.innerHTML = `<iframe title="Spotify player" src="https://open.spotify.com/embed/track/${id}?theme=0" width="100%" height="80" frameborder="0" allow="autoplay; clipboard-write; encrypted-media" loading="lazy"></iframe>`;
    }
    function ensurePlayer() {
      if (controller || !tracks.length) return Promise.resolve(controller);
      const host = el('div'); embedEl.innerHTML = ''; embedEl.append(host);
      return loadApi().then(api => new Promise(resolve => {
        api.createController(host, { uri: trackUri(tracks[track]), width: '100%', height: 80, theme: 'dark' }, c => {
          controller = c;
          c.addListener('playback_update', e => { const now = !e.data.isPaused; if (now !== playing) { playing = now; paintDeck(); } });
          resolve(c);
        });
      })).catch(() => { fallbackEmbed(); return null; });
    }
    function openDeck() {
      if (!tracks.length) { setStatus('RECORD · no records in this crate'); return; }
      state.deck = true; deck.hidden = false; requestAnimationFrame(() => deck.classList.add('visible'));
      paintDeck(); return ensurePlayer();
    }
    function closeDeck() {
      if (!state.deck) return false;
      state.deck = false; deck.classList.remove('visible'); setTimeout(() => { if (!state.deck) deck.hidden = true; }, 220);
      paintDeck(); return true;
    }
    function togglePlay() {
      if (!state.deck) { openDeck(); }
      ensurePlayer().then(c => { if (c) c.togglePlay(); else { playing = !playing; paintDeck(); } });
    }
    function step(d) {
      if (!tracks.length) return;
      track = (track + d + tracks.length) % tracks.length; paintDeck();
      if (controller) { controller.loadUri(trackUri(tracks[track])); if (playing) controller.play(); }
      else if (embedEl.querySelector('iframe')) fallbackEmbed();
    }
    if (tracks.length) track = Math.floor(Math.random() * tracks.length);

    /* ---------------------------------------------------- picking */
    // Called by the scene's hover/click ray test when the ray leaves through glass.
    function pick(e) {
      const x = e.clientX, y = e.clientY;
      const car = nearestCar(x, y, 26);
      if (car) return { name: car.police ? 'Follow the pursuit unit · P chases' : 'Follow this spinner · F', action: () => followCar(car.index) };
      if (whale?.getAnimal) {
        const wp = whalePoint(new T.Vector3()); if (wp) {
          const s = toScreen(wp, {}), edge = toScreen(v.copy(wp).addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), 46), {});
          const radius = Math.hypot(edge.x - s.x, edge.y - s.y);
          if (s.z < 1 && Math.hypot((x - s.x) / radius, (y - s.y) / (radius * .55)) < 1) return { name: 'Hail the whale · H', action: hailWhale };
        }
      }
      return null;
    }

    /* ---------------------------------------------------- keys */
    function onKey(e) {
      const k = e.key;
      if (k === 'Escape') {
        if (closeDeck()) return true;
        if (state.wipe) { setWipe(false); return true; }
        if (stopChase()) return true;
        if (state.focus) { endFocus(false); return true; }
        return false;
      }
      if (e.repeat) return false;
      if (state.deck && k === 'Enter') { togglePlay(); return true; }
      if (state.deck && k === ',') { step(-1); return true; }
      if (state.deck && k === '.') { step(1); return true; }
      switch (k.toLowerCase()) {
        case 'w': setWipe(!state.wipe); return true;
        case 'm': if (!closeDeck()) openDeck(); return true;
        case 'h': hailWhale(); return true;
        case 'p': startChase(); return true;
        case 'f': {
          if (state.focus?.kind === 'car') { endFocus(false); return true; }
          const c = nearestCar(innerWidth / 2, innerHeight / 2, Math.max(innerWidth, innerHeight)); if (c) followCar(c.index); return true;
        }
        case 's': audio?.toggle(); return true;
      }
      return false;
    }
    // Dock buttons for the extras (the scene wires the original ones).
    [['wipe-toggle', () => setWipe(!state.wipe)], ['music-toggle', () => (state.deck ? closeDeck() : openDeck())], ['whale-call', hailWhale],
     ['chase-start', startChase], ['sound-toggle', () => audio?.toggle()]]
      .forEach(([id, fn]) => { const b = document.getElementById(id); if (b) ctx.on(b, 'click', fn); });
    function paintSound(on) { const b = document.getElementById('sound-toggle'); if (!b) return; b.setAttribute('aria-pressed', String(on)); const l = b.querySelector('.kc-label'); if (l) l.textContent = on ? 'Sound' : 'Muted'; }
    if (audio) { paintSound(!audio.isMuted()); const off = audio.onChange(paintSound); timers.push({ off }); }
    // On-screen keycaps travel with the physical key, so the HUD reads as a keyboard.
    function capFor(e) {
      const k = e.key === '?' ? 'Shift+?' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      try { return document.querySelector(`#room-header .kc[aria-keyshortcuts="${CSS.escape(k)}"], #room-footer .kc[aria-keyshortcuts="${CSS.escape(k)}"]`); } catch (_) { return null; }
    }
    ctx.on(window, 'keydown', e => { if (!e.metaKey && !e.ctrlKey && !e.altKey) capFor(e)?.classList.add('kc-down'); });
    ctx.on(window, 'keyup', e => capFor(e)?.classList.remove('kc-down'));
    ctx.on(window, 'blur', () => document.querySelectorAll('.kc.kc-down').forEach(b => b.classList.remove('kc-down')));
    if (!tracks.length) document.getElementById('music-toggle')?.setAttribute('hidden', '');

    /* ---------------------------------------------------- per frame */
    let lastLightning = 0, lastComputer = false, lastNow = performance.now();
    function update() {
      const now = performance.now(), dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
      updateFocus(dt);
      fogUniforms.uFog.value += (fogGoal - fogUniforms.uFog.value) * (1 - Math.exp(-dt * 1.2));
      const spin = playing && !ctx.reduced();
      if (spin) disc.rotation.y -= dt * 3.49;
      armAngle += ((playing ? -.46 : 0) - armAngle) * (1 - Math.exp(-dt * 4)); arm.rotation.y = armAngle;
      led.material.emissiveIntensity = state.deck ? (playing ? 3 : 1.2) : 0;
      const strike = city.getLightningIntensity?.() || 0;
      if (strike > .35 && lastLightning <= .35) audio?.thunder(strike);
      lastLightning = strike;
      if (chase && now > chase.until) { chase = null; pressed('chase-start', false); }
      const inComputer = ctx.isInComputer() || ctx.isFlyingToComputer();
      if (inComputer !== lastComputer) { lastComputer = inComputer; audio?.setMuffle(inComputer ? 1 : 0); if (inComputer) setWipe(false); }
    }
    function dispose() {
      timers.forEach(t => (t.off ? t.off() : clearInterval(t)));
      stopChase(); closeDeck(); controller?.destroy?.(); deck.remove();
      scene.remove(group); disposables.forEach(d => d.dispose?.());
    }
    return { group, pick, onKey, update, dispose, isBusy: () => !!(state.deck || state.wipe || state.focus), stats: () => ({ tracks: tracks.length, focus: state.focus?.kind || null, chasing: !!traffic?.chasing?.() }) };
  }

  window.PenthouseExtras = { patchGlass, attach, wallCoord };
}());
