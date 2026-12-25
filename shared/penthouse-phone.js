/* The early touch phone lying on the desk, and the way into it.
 *
 * The model is Macky's first-generation iPhone at its real size (see CREDITS.md and
 * artwork/phone/prepare.py; the room is 4 units to a metre). phone.html runs in a frame that is
 * pinned to the model's screen while the camera flies, so the two never part.
 * The frame then opens out to fill the whole window, on its lock screen.
 */
(function () {
  'use strict';
  // The model's own screen, in room units: its size, and how high it lies above the desk.
  const SCREEN = { w: .2072, h: .3111 }, TOP = .0462;
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  // CSS matrix that carries the rectangle x0,y0..x1,y1 onto four screen points.
  function pin([x0, y0, x1, y1], q) {
    const [a, b, c, d] = q, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y;
    const dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, det = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    const m = [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h, 1];
    // The unit square's matrix, after moving the rectangle onto the unit square.
    const w = 1 / (x1 - x0), v = 1 / (y1 - y0), col = i => {
      const p = m[i * 3] * w, r = m[i * 3 + 1] * v;
      return [p, r, m[i * 3 + 2] - p * x0 - r * y0];
    };
    const [X, Y, W] = [col(0), col(1), col(2)];
    return `matrix3d(${[X[0], Y[0], 0, W[0], X[1], Y[1], 0, W[1], 0, 0, 1, 0, X[2], Y[2], 0, W[2]].join()})`;
  }

  function create(T, { model, mood, owner, anisotropy }) {
    const group = new T.Group(); group.name = 'Phone';
    group.position.set(-1.42, 3.0, .86); group.rotation.y = -.2;
    const add = (geometry, material, y) => {
      const m = new T.Mesh(geometry, material); m.rotation.x = -Math.PI / 2; m.position.y = y; group.add(m); return m;
    };
    if (model) {
      model.scale.setScalar(4); group.add(model);
      model.traverse(node => {
        if (!node.isMesh) return;
        node.castShadow = node.receiveShadow = true; node.material.envMapIntensity = .7;
        if (node.material.map) node.material.map.anisotropy = anisotropy || 1;
      });
    }

    // Its lit lock screen: the same layout the frame will show (phone.css), cropped to
    // the phone's 2:3 shape, so the still and the live page line up as one fades in.
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 768;
    const texture = new T.CanvasTexture(canvas); texture.encoding = T.sRGBEncoding; texture.anisotropy = anisotropy || 1;
    const wall = new Image();
    function draw() {
      const x = canvas.getContext('2d'), now = new Date(), W = innerWidth, H = innerHeight, cw = Math.min(W, H / 1.5), ch = cw * 1.5;
      const text = (words, size, y, at = W / 2, weight = 400) => { x.font = `${weight} ${size}px Helvetica, "Helvetica Neue", Arial, sans-serif`; x.fillText(words, at, y); };
      const gloss = (y, h) => { const g = x.createLinearGradient(0, y, 0, y + h); [[0, '90,90,90,.72'], [.5, '30,30,30,.72'], [.51, '0,0,0,.72'], [1, '0,0,0,.66']].forEach(([at, c]) => g.addColorStop(at, `rgba(${c})`)); x.fillStyle = g; x.fillRect(0, y, W, h); };
      x.setTransform(512 / cw, 0, 0, 512 / cw, -(W - cw) / 2 * 512 / cw, 0);
      x.fillStyle = '#20282c'; x.fillRect(0, 0, W, H);
      if (wall.naturalWidth) { const s = Math.max(W / wall.naturalWidth, H / wall.naturalHeight), w = wall.naturalWidth * s, h = wall.naturalHeight * s; x.drawImage(wall, (W - w) / 2, (H - h) / 2, w, h); }
      x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, W, 26); gloss(26, 119);
      const clock = (now.getHours() % 12 || 12) + ':' + String(now.getMinutes()).padStart(2, '0');
      x.fillStyle = '#fff'; text(clock + (now.getHours() < 12 ? ' AM' : ' PM'), 14, 18, W / 2, 700); text(clock, 66, 92, W / 2, 200);
      text(now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), 18, 121);
      const top = H - 242, side = Math.min(400, W - 64), left = (W - side) / 2;
      if (ch >= H - 1) {
        gloss(top, 242); x.fillStyle = '#fff'; text('Who’s signing in?', 18, top + 32);
        (owner.key === 'leon' ? ['Leon', 'Ivan'] : ['Ivan', 'Leon']).forEach((name, i) => {
          const y = top + 48 + i * 74;
          x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(left, y, side, 60);
          x.fillStyle = '#dcdee0'; x.fillRect(left + 5, y + 5, 80, 50);
          x.fillStyle = '#a0a0a0'; text('slide for ' + name, 23, y + 38, W / 2 + 36);
        });
        x.fillStyle = '#fff'; text('Back to the room', 16, H - 38);
      }
      x.setTransform(1, 0, 0, 1, 0, 0); texture.needsUpdate = true;
    }
    wall.onload = draw; draw();
    let hour = mood;
    const paint = () => { const src = `shared/assets/phone/room-${hour}${innerWidth >= innerHeight ? '-wide' : ''}.webp`; if (wall.getAttribute('src') === src) draw(); else wall.src = src; };
    const setMood = name => { hour = name; paint(); }; paint();
    addEventListener('resize', paint);
    const clock = setInterval(draw, 60000);
    const lit = new T.MeshBasicMaterial({ map: texture, toneMapped: false });
    add(new T.PlaneGeometry(SCREEN.w, SCREEN.h), lit, TOP);
    // Easier to click than something the size of a playing card across a room.
    const reach = add(new T.BoxGeometry(.5, .74, .16), new T.MeshBasicMaterial(), .08); reach.material.visible = false;

    /* ---------- the frame ---------- */
    const host = document.createElement('div'); host.id = 'phone-host'; host.inert = true;
    const frame = document.createElement('iframe'); frame.title = 'Phone'; frame.allow = 'fullscreen; autoplay; encrypted-media; clipboard-write';
    let loaded = false, wanted = 0;
    frame.addEventListener('load', () => { loaded = true; host.style.opacity = wanted; });
    function load() {
      if (frame.src) return;
      const query = new URLSearchParams(location.search); query.delete('scene'); query.set('as', owner.key); query.set('embed', '');
      frame.src = 'phone.html?' + query; host.append(frame); document.body.append(host);
    }

    /* ---------- the camera ---------- */
    const center = new T.Vector3(), top = new T.Vector3(), up = new T.Vector3(), dir = new T.Vector3(), away = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
    const look = new T.Matrix4(), aim = new T.Quaternion(), turn = new T.Quaternion(), step = new T.Quaternion();
    function distance(camera) {
      const span = 2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      const share = Math.min(1, innerWidth / innerHeight * SCREEN.h / SCREEN.w);
      return SCREEN.h / (span * share);
    }
    // u = 0 is the view the visitor left; u = 1 is straight above the screen. The
    // distance shrinks by a steady ratio, so the phone grows at an even pace.
    function place(camera, u, outer) {
      group.updateMatrixWorld(true);
      center.set(0, TOP, 0).applyMatrix4(group.matrixWorld);
      top.set(0, 0, -1).transformDirection(group.matrixWorld);
      const e = u * u * u * (u * (u * 6 - 15) + 10);
      away.subVectors(outer.position, center); const far = away.length(), near = distance(camera); away.divideScalar(far);
      turn.setFromUnitVectors(away, Y); step.identity().slerp(turn, smooth(e));
      dir.copy(away).applyQuaternion(step);
      camera.position.copy(center).addScaledVector(dir, far * Math.pow(near / far, e));
      up.copy(Y).lerp(top, smooth(e)).normalize();
      aim.setFromRotationMatrix(look.lookAt(camera.position, center, up));
      camera.quaternion.copy(outer.quaternion).slerp(aim, smooth(u / .55));
      camera.updateMatrixWorld(true);
    }
    const point = (camera, x, z) => { const p = new T.Vector3(x, TOP, z).applyMatrix4(group.matrixWorld).project(camera); return { x: (p.x + 1) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2, behind: p.z > 1 }; };
    function show(camera, u) {
      // The page is laid out for the window from the start and only ever scaled.
      const w = innerWidth, h = innerHeight, open = smooth((u - .84) / .16);
      const x = SCREEN.w / 2, z = SCREEN.h / 2, corners = [point(camera, -x, -z), point(camera, x, -z), point(camera, x, z), point(camera, -x, z)];
      wanted = corners.some(c => c.behind) ? 0 : smooth((u - .6) / .2);
      host.style.opacity = loaded ? wanted : 0; host.style.visibility = wanted ? 'visible' : 'hidden';
      if (!wanted) return;
      // The part of the page that has the phone's own 2:3 shape, opening to all of it.
      const cw = Math.min(w, h / 1.5), ch = cw * 1.5, left = mix((w - cw) / 2, 0, open), crop = [left, 0, w - left, mix(ch, h, open)];
      const ends = [{ x: 0, y: 0 }, { x: innerWidth, y: 0 }, { x: innerWidth, y: innerHeight }, { x: 0, y: innerHeight }];
      host.style.width = w + 'px'; host.style.height = h + 'px';
      host.style.clipPath = left > .5 || h - crop[3] > .5 ? `inset(0 ${left}px ${h - crop[3]}px ${left}px)` : 'none';
      host.style.transform = open === 1 ? 'none' : pin(crop, corners.map((c, i) => ({ x: mix(c.x, ends[i].x, open), y: mix(c.y, ends[i].y, open) })));
    }
    function setOpen(on) {
      host.inert = !on; host.classList.toggle('is-open', on);
      if (on) frame.focus({ preventScroll: true }); else { host.style.opacity = 0; host.style.visibility = 'hidden'; }
    }
    // Picking it up always starts at "Who's signing in?".
    const lock = () => { try { frame.contentWindow.PhoneLock?.(); } catch (_) { /* still loading: it starts locked anyway */ } };
    return { group, load, lock, place, show, setOpen, setMood, dispose() { clearInterval(clock); removeEventListener('resize', paint); host.remove(); } };
  }
  window.PenthousePhone = { create, pin };
}());
