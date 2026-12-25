/* Penthouse extras: the playful layer on top of the room.
 *   - Fogged glass: condensation gathers low on the panes. Press W and drag on
 *     the glass to wipe it clear; the rain slowly fogs it again.
 *   - The holographic whale answers when hailed (click it, or H). The view only
 *     tracks it while it can be seen through the glass, so it never parks on a
 *     wall; hailing again lets go.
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
  const fogUniforms = { uWipe: { value: null }, uFog: { value: .55 }, uFogColor: { value: null } };
  function ensureMask(T) {
    if (mask) return;
    mask = document.createElement('canvas'); mask.width = MASK_W; mask.height = MASK_H;
    maskCtx = mask.getContext('2d'); maskCtx.fillStyle = '#000'; maskCtx.fillRect(0, 0, MASK_W, MASK_H);
    maskTex = new T.CanvasTexture(mask); maskTex.minFilter = T.LinearFilter; maskTex.generateMipmaps = false;
    fogUniforms.uWipe.value = maskTex; fogUniforms.uFogColor.value = new T.Vector3(.16, .19, .21);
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
      shader.uniforms.uWipe = fogUniforms.uWipe; shader.uniforms.uFog = fogUniforms.uFog; shader.uniforms.uFogColor = fogUniforms.uFogColor;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFogWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFogWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vFogWorld; uniform sampler2D uWipe; uniform float uFog; uniform vec3 uFogColor;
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
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, fogged * .85);
  gl_FragColor.a = gl_FragColor.a + (1. - gl_FragColor.a) * fogged * .62;
}`);
    };
    material.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|fog-wipe'; };
    material.needsUpdate = true;
  }

  /* --------------------------------------------------------------- helpers */
  function el(tag, cls, html) { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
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
    const state = { wipe: false, deck: false, focus: null };
    const raycaster = new T.Raycaster(), ndc = new T.Vector2(), v = new T.Vector3(), v2 = new T.Vector3();
    const timers = [];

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
      endFocus();
      const reduced = ctx.reduced();
      const point = typeof source === 'function' ? source : () => source;
      // Reduced motion: turn once toward the target instead of tracking it.
      const fixed = reduced ? point(new T.Vector3()).clone() : null;
      controls.focus(fixed || (out => point(out)));
      state.focus = { kind: opts.kind || '', until: performance.now() + (opts.seconds || 6) * 1000, fov: opts.fov || baseFov() * .62, onEnd: opts.onEnd };
    }
    function endFocus() {
      if (!state.focus) return;
      const done = state.focus; state.focus = null; controls.focus(null);
      done.onEnd?.();
    }
    function updateFocus(dt) {
      if (state.focus && (ctx.isFlying() || ctx.isInComputer() || !controls.isFocused() || performance.now() > state.focus.until)) {
        endFocus();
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
    let wiping = null, wipeIdle = 999, fogBase = .55, fogGoal = fogBase;
    // Cold rain or a cool morning mists the panes; at noon they are clear until
    // someone breathes on them.
    function setMood(name) {
      sheen.value = name === 'noon' ? .3 : 1;
      fogBase = name === 'noon' ? 0 : name === 'morning' ? .1 : .55; if (!state.wipe) fogGoal = fogBase;
      if (name === 'night') fogUniforms.uFogColor.value.set(.16, .19, .21); else fogUniforms.uFogColor.value.set(.72, .74, .74);
      audio?.setRain(name === 'night');
    }
    function setWipe(on) {
      state.wipe = !!on;
      // Breathing on the glass: the panes fog up more while wipe mode is on.
      fogGoal = state.wipe ? 1 : fogBase;
      ctx.renderer.domElement.classList.toggle('wipe-mode', state.wipe);
      ctx.say();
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
      if (state.focus?.kind === 'whale') { endFocus(); return; }
      whale.react(); audio?.whaleCall();
      focusOn(tracker(() => [whalePoint], 2500), { kind: 'whale', seconds: 7, fov: baseFov() * .72 });
    }

    /* ---------------------------------------------------- personal objects */
    function std(color, rough, metal, extra) { return own(new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal || 0 }, extra || {}))); }
    function mesh(geometry, material, parent, pos, rot) {
      const m = new T.Mesh(own(geometry), material); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    }
    // Turntable on the free end of the desk: a Pioneer XL-A700S (see CREDITS.md).
    // artwork/turntable/prepare.py splits it into Body, Platter, Arm and Lid. Real size: the room is 4 units to a metre.
    const DECK_SCALE = 4, ARM_REST = .62;
    const tt = new T.Group(); tt.name = 'Turntable'; tt.position.set(-.68, 3.0, -.56); tt.rotation.y = .34; tt.scale.setScalar(DECK_SCALE);
    const parts = {};
    // The high noon sun would bleach the wood, vinyl and steel to one pale sheen.
    const sheen = { value: 1 };
    function temperSheen(m) {
      m.onBeforeCompile = shader => {
        shader.uniforms.uSheen = sheen;
        shader.fragmentShader = 'uniform float uSheen;\n' + shader.fragmentShader.replace('#include <aomap_fragment>',
          '#include <aomap_fragment>\nreflectedLight.directSpecular *= uSheen; reflectedLight.indirectSpecular *= mix(1., uSheen, .5);');
      };
      m.customProgramCacheKey = () => 'turntable-sheen'; return m;
    }
    if (ctx.turntable) {
      tt.add(ctx.turntable);
      ctx.turntable.traverse(o => {
        if (['Platter', 'Arm', 'Lid'].includes(o.name)) parts[o.name] = o;
        if (!o.isMesh) return;
        own(o.geometry); const m = own(o.material), glass = m.name === 'glass';
        Object.values(m).forEach(t => { if (t?.isTexture) { own(t); t.anisotropy = 8; } });
        m.side = glass ? T.DoubleSide : T.FrontSide;
        // The baked normals only add dents around the platter; the shapes are modelled.
        m.normalMap = null; if (!glass) temperSheen(m);
        if (glass) { m.opacity = .16; m.depthWrite = false; }
        o.castShadow = !glass; o.receiveShadow = !glass;
      });
    }
    // The paper label carries whichever track is on.
    let labelTrack = -1;
    const labelCanvas = document.createElement('canvas'); labelCanvas.width = labelCanvas.height = 512;
    const labelTex = own(new T.CanvasTexture(labelCanvas)); labelTex.encoding = T.sRGBEncoding; labelTex.anisotropy = 8;
    function drawRecord(track) {
      const x = labelCanvas.getContext('2d'), c = 256, ink = '#e9dfc6', sans = '"Hiragino Sans", "Noto Sans", Helvetica, Arial, sans-serif';
      x.fillStyle = '#54130f'; x.fillRect(0, 0, 512, 512);
      x.strokeStyle = ink; x.lineWidth = 3; x.beginPath(); x.arc(c, c, 238, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 4; x.beginPath(); x.arc(c, c, 86, 0, Math.PI * 2); x.stroke();
      x.fillStyle = ink; x.textAlign = 'center';
      x.font = '600 24px ' + sans; x.fillText('STEREO', c, 92); x.fillRect(c - 120, 112, 240, 2);
      x.font = '20px ' + sans; x.fillText('SIDE A', 108, c + 7); x.fillText('33⅓', 404, c + 7);
      x.font = '700 34px ' + sans; x.fillText((track?.title || '').slice(0, 18), c, 382, 350);
      x.font = '24px ' + sans; x.fillText((track?.artist || '').slice(0, 26), c, 420, 290);
      labelTex.needsUpdate = true;
    }
    drawRecord(null);
    // Groove relief: each fine ring leans in or out, so light breaks into the
    // bright wedges real vinyl shows instead of one flat sheen.
    function grooveMap() {
      const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
      const x = c.getContext('2d'), image = x.createImageData(N, N), d = image.data, lean = [];
      for (let i = 0; i < N; i++) { const h = Math.sin(i * 127.1) * 43758.5453; lean.push(((h - Math.floor(h)) * 2 - 1) * .42); }
      const gaps = [.46, .58, .69, .81, .955];   // run-out, track breaks and lead-in, as a share of the radius
      for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 4) {
        const dx = i + .5 - N / 2, dy = N / 2 - j - .5, radius = Math.hypot(dx, dy) || 1, share = radius / (N / 2);
        const smooth = share < gaps[0] || gaps.some(g => Math.abs(share - g) < .005), t = smooth ? 0 : lean[Math.floor(radius / 1.5)];
        d[k] = 127.5 + 127.5 * t * dx / radius; d[k + 1] = 127.5 + 127.5 * t * dy / radius; d[k + 2] = 127.5 + 127.5 * Math.sqrt(1 - t * t); d[k + 3] = 255;
      }
      x.putImageData(image, 0, 0);
      const map = own(new T.CanvasTexture(c)); map.anisotropy = 8; return map;
    }
    if (parts.Platter) {
      const lift = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, flat = [-Math.PI / 2, 0, 0];
      const label = mesh(new T.RingGeometry(.0036, .0485, 64), std(0xffffff, .78, 0, Object.assign({ map: labelTex }, lift)), parts.Platter, [0, .1126, 0], flat);
      const grooves = mesh(new T.RingGeometry(.0485, .1465, 96), temperSheen(std(0x050506, .26, 0, Object.assign({ envMapIntensity: .5, normalMap: grooveMap() }, lift))), parts.Platter, [0, .1126, 0], flat);
      label.castShadow = grooves.castShadow = false;
    }
    // The strobe lamp beside the platter lights while the records are out.
    const led = mesh(new T.CylinderGeometry(.0035, .0035, .002, 16), std(0x331a00, .3, 0, { emissive: new T.Color(0xffa23a), emissiveIntensity: 0 }), tt, [-.178, .094, .11]);
    led.visible = !!ctx.turntable;
    if (parts.Arm) parts.Arm.rotation.y = ARM_REST;
    group.add(tt);
    ctx.hotspot(tt, 'Play a record', () => { if (!closeDeck()) openDeck(); });
    // The arm is authored on the record; at rest it swings clear, back to its post.
    let armAngle = ARM_REST;

    /* ---------------------------------------------------- record deck UI */
    const crate = window.PROFILES?.[ctx.owner.key]?.nowPlaying || [];
    const tracks = crate.filter(t => /open\.spotify\.com\/track\/([A-Za-z0-9]+)/.test(t.url || ''));
    let track = 0, playing = false, controller = null, apiPromise = null, embedEl = null;
    // The record speaks through the room's sentence (index.html, data-say="record").
    // Spotify's player only makes the sound; it is shown if the browser insists on
    // a press of its own play button.
    const deck = el('div'); deck.id = 'record-deck'; deck.inert = true; (document.getElementById('room-line') || document.body).append(deck);
    embedEl = el('div'); deck.append(embedEl);
    const say = name => document.querySelector('[data-record="' + name + '"]');
    let pending = false, blocked = false, waitTimer = 0, pauseTimer = 0;
    [['play', togglePlay], ['next', () => step(1)], ['prev', () => step(-1)], ['close', () => closeDeck()], ['open', () => openDeck()]]
      .forEach(([name, fn]) => { const b = say(name); if (b) ctx.on(b, 'click', fn); });
    function trackUri(t) { return 'spotify:track:' + t.url.match(/track\/([A-Za-z0-9]+)/)[1]; }
    function paintDeck() {
      const t = tracks[track]; if (!t) return;
      const write = (name, text) => { const n = say(name); if (n && n.textContent !== text) n.textContent = text; };
      write('lead', blocked ? 'Press play on Spotify’s player to hear' : playing ? 'You’re hearing' : pending ? 'Putting on' : 'On the record player:');
      write('title', t.title); write('artist', t.artist);
      const link = say('title'); if (link) link.href = t.url;
      write('play', playing || pending ? 'Pause it' : 'Play it');
      write('close', playing ? 'let it play' : 'put it away');
      const aside = say('aside'); if (aside) aside.hidden = !playing || state.deck;
      const shown = blocked && state.deck; deck.classList.toggle('visible', shown); deck.inert = !shown;
      if (labelTrack !== track) { labelTrack = track; drawRecord(t); }
      audio?.setDuck(playing ? 1 : 0);
    }
    function setPlaying(on) {
      clearTimeout(pauseTimer);
      if (on) { clearTimeout(waitTimer); pending = blocked = false; }
      playing = on; paintDeck();
    }
    // Asked to play: if no sound has started after a while, offer Spotify's own button.
    function expectSound() {
      pending = true; clearTimeout(waitTimer);
      waitTimer = setTimeout(() => { if (pending) { pending = false; blocked = true; paintDeck(); } }, 6000);
      paintDeck();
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
          c.addListener('playback_update', e => {
            if (!e.data.isPaused) { if (!playing) setPlaying(true); else clearTimeout(pauseTimer); return; }
            // Changing records reports a brief pause; only a lasting one counts.
            clearTimeout(pauseTimer); if (playing) pauseTimer = setTimeout(() => setPlaying(false), 900);
          });
          resolve(c);
        });
      })).catch(() => { fallbackEmbed(); return null; });
    }
    function openDeck() {
      if (!tracks.length || state.deck) return;
      state.deck = true; paintDeck(); ctx.say(); return ensurePlayer();
    }
    function closeDeck() {
      if (!state.deck) return false;
      state.deck = false; if (pending) stopWaiting(); paintDeck(); ctx.say(); return true;
    }
    function stopWaiting() { clearTimeout(waitTimer); pending = false; controller?.pause(); }
    function togglePlay() {
      openDeck();
      if (pending) { stopWaiting(); paintDeck(); return; }
      if (playing) { controller?.pause(); setPlaying(false); return; }
      expectSound();
      ensurePlayer().then(c => {
        if (!pending) return;
        if (c) c.resume ? c.resume() : c.togglePlay();
        else { clearTimeout(waitTimer); pending = false; blocked = true; paintDeck(); }
      });
    }
    function step(d) {
      if (!tracks.length) return;
      const go = playing || pending;
      track = (track + d + tracks.length) % tracks.length; paintDeck();
      if (controller) { controller.loadUri(trackUri(tracks[track])); if (go) { controller.play(); if (!playing) expectSound(); } }
      else if (embedEl.querySelector('iframe')) fallbackEmbed();
    }
    if (tracks.length) track = Math.floor(Math.random() * tracks.length);

    /* ---------------------------------------------------- picking */
    // Called by the scene's hover/click ray test when the ray leaves through glass.
    function pick(e) {
      const x = e.clientX, y = e.clientY;
      if (whale?.getAnimal) {
        const wp = whalePoint(new T.Vector3()); if (wp) {
          const s = toScreen(wp, {}), edge = toScreen(v.copy(wp).addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), 46), {});
          const radius = Math.hypot(edge.x - s.x, edge.y - s.y);
          if (s.z < 1 && Math.hypot((x - s.x) / radius, (y - s.y) / (radius * .55)) < 1) return { name: 'Call the whale', action: hailWhale };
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
        if (state.focus) { endFocus(); return true; }
        return false;
      }
      if (e.repeat) return false;
      if (state.deck && k === 'Enter' && !e.target.closest?.('button, a')) { togglePlay(); return true; }
      if (state.deck && k === ',') { step(-1); return true; }
      if (state.deck && k === '.') { step(1); return true; }
      switch (k.toLowerCase()) {
        case 'w': setWipe(!state.wipe); return true;
        case 'm': if (!closeDeck()) openDeck(); return true;
        case 'h': hailWhale(); return true;
        case 's': audio?.toggle(); return true;
      }
      return false;
    }
    function paintSound(on) { const b = document.getElementById('sound-toggle'); if (!b) return; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'on' : 'off'; }
    [['wipe-stop', () => setWipe(false)], ['sound-toggle', () => audio?.toggle()]]
      .forEach(([id, fn]) => { const b = document.getElementById(id); if (b) ctx.on(b, 'click', fn); });
    if (audio) { paintSound(!audio.isMuted()); const off = audio.onChange(paintSound); timers.push({ off }); }

    /* ---------------------------------------------------- per frame */
    let lastLightning = 0, lastComputer = false, lastFlying = false, lastNow = performance.now();
    function update() {
      const now = performance.now(), dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
      updateFocus(dt);
      fogUniforms.uFog.value += (fogGoal - fogUniforms.uFog.value) * (1 - Math.exp(-dt * 1.2));
      const spin = playing && !ctx.reduced();
      if (spin && parts.Platter) parts.Platter.rotation.y -= dt * 3.49;
      armAngle += ((playing ? 0 : ARM_REST) - armAngle) * (1 - Math.exp(-dt * 4)); if (parts.Arm) parts.Arm.rotation.y = armAngle;
      led.material.emissiveIntensity = state.deck ? (playing ? 3 : 1.2) : 0;
      // Walking off leaves the record on and gives the sentence back to the view.
      const flying = ctx.isFlying(); if (flying && !lastFlying) closeDeck(); lastFlying = flying;
      const strike = city.getLightningIntensity?.() || 0;
      if (strike > .35 && lastLightning <= .35) audio?.thunder(strike);
      lastLightning = strike;
      const inComputer = ctx.isInComputer() || ctx.isFlyingToComputer();
      if (inComputer !== lastComputer) { lastComputer = inComputer; audio?.setMuffle(inComputer ? 1 : 0); if (inComputer) setWipe(false); }
    }
    function dispose() {
      timers.forEach(t => (t.off ? t.off() : clearInterval(t)));
      clearTimeout(waitTimer); clearTimeout(pauseTimer); closeDeck(); controller?.destroy?.(); deck.remove();
      scene.remove(group); disposables.forEach(d => d.dispose?.());
    }
    return { group, pick, onKey, update, dispose, setMood, isWiping: () => state.wipe, isDeckOpen: () => state.deck, isBusy: () => !!(state.deck || state.wipe || state.focus), stats: () => ({ tracks: tracks.length, focus: state.focus?.kind || null }) };
  }

  window.PenthouseExtras = { patchGlass, attach, wallCoord };
}());
