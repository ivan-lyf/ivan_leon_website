/* The touch phone: what phones get instead of the room (index.html sends them to
 * phone.html). Everything on it comes from the same <person>/profile.js files as the
 * Macintosh desktop; only icons, short names and the alert and chat wording live here.
 * Add ?scene=phone to see it on a computer.
 */
(function () {
  'use strict';
  const PROFILES = window.PROFILES, root = document.getElementById('phone');
  const ROOM = window.ROOM || null; // set when it runs on the room's desk phone
  const OWNER = window.ROOM_OWNER, IDS = OWNER === 'leon' ? ['leon', 'ivan'] : ['ivan', 'leon'];

  /* ---------- icons ---------- */
  const GLYPH = {
    sofa: 'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM5 18v2M19 18v2',
    book: 'M12 6c-2-2-6-2-9-1v14c3-1 7-1 9 1c2-2 6-2 9-1V5c-3-1-7-1-9 1zM12 6v14',
    snow: 'M12 2v20M3 7l18 10M21 7L3 17M12 6l-3-2M12 6l3-2M12 18l-3 2M12 18l3 2',
    fork: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-3 2-3 8 0 9v9',
    target: 'M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14M12 2v6M12 16v6M2 12h6M16 12h6',
    orbit: 'M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6M3 16C1 11 17 3 21 8s-14 13-18 8',
    chart: 'M3 20h18M4 15l5-5l4 3l7-8',
    term: 'M4 7l5 5l-5 5M12 18h8',
    chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
    shirt: 'M8 3l-6 4l3 4l2-1v11h10V10l2 1l3-4l-6-4c-1 3-7 3-8 0',
    door: 'M6 21V3h12v18M4 21h16M14 12h1',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    bug: 'M8 9h8v7a4 4 0 0 1-8 0zM9 9a3 3 0 0 1 6 0M4 8l4 3M20 8l-4 3M3 15h5M16 15h5',
    talk: 'M3 5h10v8H7l-4 3zM11 16h6l4 3v-9h-4',
    tag: 'M3 12V4h8l10 10l-8 8zM7 8h.1',
    sword: 'M5 3l11 11M3 5l11 11M13 19l6-6M16 16l5 5',
    lambda: 'M7 4h3l8 16M12 9L6 20',
    pad: 'M7 7h10a5 5 0 0 1 4 8c-1 3-4 3-5 0H8c-1 3-4 3-5 0a5 5 0 0 1 4-8zM8 9.5v4M6 11.5h4M16 10h.1M17 13h.1',
    cat: 'M5 4l4 3h6l4-3v9a7 7 0 0 1-14 0zM9 12h.1M15 12h.1M11 15.5h2M2 13h3M19 13h3',
    gym: 'M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10',
    camera: 'M3 7h5l2-3h4l2 3h5v13H3zM12 10a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7',
    hill: 'M2 20L10 5l4 7l2-3l6 11zM7.5 10l2.5 2l2-2',
    code: 'M8 7l-5 5l5 5M16 7l5 5l-5 5M14 4l-4 16',
    doc: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
    lines: 'M5 10h14M5 14h14M5 18h9',
    bubble: 'M12 4c5 0 9 3 9 7s-4 7-9 7c-1 0-2 0-3-.4L5 20l1-3.6C4 15 3 13 3 11c0-4 4-7 9-7z',
    note: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    work: 'M3 8h18v12H3zM9 8V4h6v4M3 13h18',
    room: 'M3 21V6l9-3l9 3v15M3 21h18M9 21v-7h6v7',
    lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3'
  };
  // Project id: short name for under the icon, top and bottom colour, glyph.
  // A project that is not listed still appears, with a plain page icon.
  const LOOK = {
    'roomie': ['Roomie', '#5fa8e8', '#1d5fae', 'sofa'],
    'bindr': ['Bindr', '#e58a8a', '#a3303c', 'book'],
    'whistler-forecast': ['Powder', '#8fd0ea', '#2f7fa8', 'snow'],
    'rate-my-dish': ['Rate My Dish', '#ff9a4d', '#d9481c', 'fork'],
    'cs2-tactics': ['CS2 Tactics', '#5a6675', '#1d242d', 'target'],
    'gravity-sandbox': ['Gravity', '#5b7bd5', '#1b2a6b', 'orbit'],
    'fpga-market-data': ['Market Data', '#4cb87a', '#136b3c', 'chart'],
    'unix-shell': ['Unix Shell', '#4a4a4a', '#0c0c0c', 'term'],
    'virtual-memory': ['Memory', '#b98adf', '#5d2f8f', 'chip'],
    'cs2-quant': ['CS2 Quant', '#4cb87a', '#136b3c', 'chart'],
    'ui-library': ['UI Library', '#5b9be0', '#1d4f94', 'grid'],
    'garderobe': ['GARDEROBE', '#4a4038', '#15110e', 'shirt'],
    'domusmat': ['DoMusMat', '#e0a45c', '#9a5518', 'door'],
    'pdf-translator': ['Translator', '#e58a8a', '#a3303c', 'talk'],
    'drop-tracker': ['Drop Tracker', '#8a8f98', '#33373d', 'tag'],
    'buglens': ['BugLens', '#e06a6a', '#8f1f2b', 'bug'],
    'drafted': ['Drafted', '#d9b45a', '#7a5716', 'sword'],
    'lineups-cs2': ['Lineups', '#5a6675', '#1d242d', 'target'],
    'better-cli': ['Better CLI', '#4a4a4a', '#0c0c0c', 'term'],
    'mylisp': ['mylisp', '#b98adf', '#5d2f8f', 'lambda'],
    // Side Hustle
    'sh-gaming': ['Gaming', '#8a78e0', '#3b2a96', 'pad'],
    'sh-cat': ['Cat', '#f0a860', '#a8551a', 'cat'],
    'sh-gym': ['Gym', '#8a8f98', '#33373d', 'gym'],
    'sh-photo': ['Photos', '#5cc3c0', '#176d74', 'camera'],
    'sh-snowboard': ['Snowboard', '#8fd0ea', '#2f7fa8', 'hill']
  };
  const SYSTEM = {
    about: { name: 'About', bg: 'linear-gradient(#7a4a22 0 24%, #fdf2a0 24%, #efd75c)', glyph: 'lines', ink: '#7a5520' },
    experience: { name: 'Experience', bg: 'linear-gradient(#c79a62, #7a4d1c)', glyph: 'work' },
    records: { name: 'Records', bg: 'linear-gradient(#ffb44a, #e0660f)', glyph: 'note' },
    contact: { name: 'Contact', bg: 'linear-gradient(#86e36f, #1f9a2a)', glyph: 'bubble' },
    leetcode: { name: 'LeetCode', bg: 'linear-gradient(#ffc45c, #c9780c)', glyph: 'code' },
    resume: { name: 'Résumé', bg: 'linear-gradient(#fdfdfd, #b9c0c8)', glyph: 'doc', ink: '#33506f' },
    room: { name: 'The Room', bg: 'linear-gradient(#d9b48c, #8b6240)', glyph: 'room' },
    lock: { name: 'Lock', bg: 'linear-gradient(#8c8c8c, #3a3a3a)', glyph: 'lock' }
  };
  const HELLO = {
    ivan: ['Hi, I’m Ivan!', 'Want to talk shop, or snowboards? Pick a way to reach me.'],
    leon: ['Hi, I’m Leon!', 'Pick a way to reach me.']
  };

  /* ---------- helpers ---------- */
  function h(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'style') node.style.cssText = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...kids.flat(Infinity).filter(kid => kid != null && kid !== false));
    return node;
  }
  function glyph(name, size, ink, weight) {
    const holder = h('span', { html: `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${ink || '#fff'}" stroke-width="${weight || 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${GLYPH[name]}"/></svg>` });
    return holder.firstChild;
  }
  const out = { target: '_blank', rel: 'noopener' };
  const memory = {
    read() { try { return JSON.parse(sessionStorage.getItem('phone')) || {}; } catch (e) { return {}; } },
    write() { try { sessionStorage.setItem('phone', JSON.stringify({ who, met, opened })); } catch (e) { /* private mode */ } }
  };
  // Reads one of the profile's own HTML documents without putting it on the page.
  // Its galleries are drawn by the Macintosh engine (mac.js); here the pictures are
  // set aside so the view can show them as carousels.
  let pictures = [];
  window.galleryHTML = shots => { pictures.push(...(shots || [])); return ''; };
  function documentOf(id, name) {
    const build = PROFILES[id][name];
    if (!build) return null;
    return new DOMParser().parseFromString(build(PROFILES[id], PROFILES[id === 'ivan' ? 'leon' : 'ivan']), 'text/html').body;
  }

  /* ---------- state ---------- */
  const saved = memory.read();
  let who = PROFILES[saved.who] ? saved.who : '', met = saved.met || {}, opened = saved.opened || {};
  let person = who || OWNER, current = null, alertTimer, moved = false;

  /* Horizontal drags. Vertical ones are left to the browser's own scrolling
     (touch-action: pan-y), which then cancels the pointer. */
  function slide(node, { start, move, end, from = 8 }) {
    let drag = null;
    node.addEventListener('pointerdown', e => {
      if (drag || !e.isPrimary || (start && start(e) === false)) return;
      e.stopPropagation();
      moved = false; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0 };
    });
    node.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(e.clientY - drag.y) > 12 && Math.abs(e.clientY - drag.y) > Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) < from) return;
        drag.on = moved = true;
        try { node.setPointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
      drag.dx = dx; move(dx);
    });
    const stop = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const last = drag; drag = null;
      if (last.on) { end(e.type === 'pointercancel' ? 0 : last.dx); setTimeout(() => { moved = false; }, 60); }
    };
    node.addEventListener('pointerup', stop);
    node.addEventListener('pointercancel', stop);
  }
  // A drag that ends over a link or button is not a tap on it.
  root.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
  root.addEventListener('dragstart', e => e.preventDefault());

  /* ---------- status bar and clock ---------- */
  // Shows the signed-in person's address; the lock screen shows the site's own.
  function bar(id = person) {
    return h('div', { class: 'bar' }, h('span', {}, PROFILES[id].domain), h('span', { class: 'time' }),
      h('span', { html: '<svg aria-hidden="true" width="26" height="12" fill="none" stroke="#fff" style="display:block"><path d="M.5.5h22v11H.5z"/><path d="M3 3h15v6H3z" stroke="none" fill="#fff"/><path d="M24.5 4v4"/></svg>' }));
  }
  function clockText() {
    const now = new Date(), hour = now.getHours();
    return { short: (hour % 12 || 12) + ':' + String(now.getMinutes()).padStart(2, '0'), half: hour < 12 ? 'AM' : 'PM', now };
  }
  function tick() {
    const { short, half, now } = clockText();
    root.querySelectorAll('.time').forEach(node => { node.textContent = short + ' ' + half; });
    lock.querySelector('.clock b').textContent = short;
    lock.querySelector('.clock span').textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }

  /* ---------- lock screen: who is signing in ---------- */
  function track(id) {
    const name = PROFILES[id].name;
    const label = h('span', { class: 'shine', 'aria-hidden': 'true' }, 'slide for ' + name);
    let nudged = false;
    const knob = h('button', {
      type: 'button', class: 'knob', 'aria-label': 'Sign in as ' + name,
      onclick: e => {
        // Keyboards sign in at once. A tap shows which way to slide; a second one signs in.
        if (e.detail === 0 || nudged) return signIn(id);
        nudged = true; knob.style.transform = 'translateX(46px)';
        setTimeout(() => { knob.style.transform = ''; }, 260);
      },
      html: '<svg aria-hidden="true" width="30" height="24" viewBox="0 0 30 24"><path d="M1 8h15V1l13 11l-13 11v-7H1z" fill="#8a8f94"/></svg>'
    });
    const line = h('div', { class: 'track' }, label, knob);
    const room = () => line.clientWidth - knob.offsetWidth - 10;
    slide(knob, {
      from: 2,
      move(dx) {
        const x = Math.max(0, Math.min(room(), dx));
        knob.style.transition = 'none'; knob.style.transform = `translateX(${x}px)`;
        label.style.opacity = 1 - Math.min(1, x / 110);
      },
      end(dx) {
        knob.style.transition = ''; knob.style.transform = ''; label.style.opacity = '';
        if (dx > room() * .85) signIn(id);
      }
    });
    return line;
  }
  // Tall and wide stills of the room; the stylesheet picks one by the window's shape.
  const still = shape => `url("${new URL(`shared/assets/phone/room-${window.PenthouseTime.now()}${shape}.webp`, document.baseURI)}")`;
  root.style.setProperty('--wall', still('')); root.style.setProperty('--wall-wide', still('-wide'));
  const lock = h('section', { id: 'lock', class: 'layer', 'aria-label': 'Lock screen' }, bar(OWNER),
    h('div', { class: 'clock gloss' }, h('b'), h('span')),
    h('div', { class: 'who gloss' }, h('p', {}, 'Who’s signing in?'), IDS.map(track),
      ROOM ? h('button', { type: 'button', class: 'put-down', onclick: () => ROOM.exitPhone() }, 'Back to the room') : null));
  const home = h('section', { id: 'home', class: 'layer', 'aria-label': 'Home screen' });
  const app = h('section', { id: 'app', class: 'layer shut' });
  root.append(home, app, lock);

  function signIn(id) {
    who = person = id; memory.write();
    // Browsers that allow it (Android) hide the address bar; iPhones do not offer this.
    const page = (ROOM ? window.parent : window).document.documentElement;
    if (matchMedia('(pointer: coarse)').matches && page.requestFullscreen) {
      page.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    drawHome(); layers();
    clearTimeout(alertTimer);
    if (!met[id]) alertTimer = setTimeout(() => { if (who === id && !current) ask(); }, 900);
  }
  function signOut() { clearTimeout(alertTimer); who = ''; memory.write(); layers(); }
  function layers() {
    lock.classList.toggle('away', !!who); lock.inert = !!who;
    home.classList.toggle('behind', !!current); home.inert = !who || !!current;
    app.classList.toggle('shut', !current); app.inert = !current;
  }

  /* ---------- home screen ---------- */
  function dress(entry, kind) {
    const [name, top, bottom, art] = LOOK[entry.id] || [entry.name, '#8fa3b8', '#46586c', 'doc'];
    return { key: entry.id, name, bg: `linear-gradient(${top}, ${bottom})`, glyph: art, [kind]: entry };
  }
  const projects = () => PROFILES[person].projects.map(entry => dress(entry, 'project'));
  // Desktop folders that carry their own items (Side Hustle) become folders here too.
  const folders = () => [{ name: 'Projects', items: projects(), counted: true },
    ...PROFILES[person].icons.filter(entry => entry.items).map(entry => ({ name: entry.label, items: entry.items.map(item => dress(item, 'story')) }))];
  const system = key => ({ key, ...SYSTEM[key] });
  const unopened = () => projects().filter(item => !opened[person + '/' + item.key]).length;
  function tile(item) { return h('span', { class: 'tile', style: 'background:' + item.bg }, glyph(item.glyph, 38, item.ink)); }
  function icon(item) {
    return h('button', { type: 'button', class: 'icon', onclick: () => tap(item) }, tile(item), h('span', { class: 'name' }, item.name));
  }
  function tap(item) {
    if (home.classList.contains('wiggle')) return home.classList.remove('wiggle');
    if (item.key === 'lock') return signOut();
    if (item.key === 'room') {
      if (ROOM) return ROOM.exitPhone();
      const query = new URLSearchParams(location.search);
      query.set('as', person); query.set('scene', 'room');
      location.href = './?' + query; return;
    }
    open(item);
  }
  function fold(which) {
    const buttons = [...home.querySelectorAll('[aria-expanded]')], drawer = home.querySelector('.fold');
    home.classList.toggle('folded-out', which >= 0);
    buttons.forEach((button, i) => button.setAttribute('aria-expanded', String(i === which)));
    if (which < 0) return;
    // The drawer keeps its icons while it slides shut, so only fill it on opening.
    const { name, items } = folders()[which];
    drawer.firstChild.replaceChildren(h('h2', {}, name), h('div', { class: 'icons' }, items.map(icon)));
    home.style.setProperty('--fold-at', which);
  }
  function count() {
    const left = unopened(), badge = home.querySelector('.badge');
    badge.textContent = left; badge.hidden = !left;
    badge.setAttribute('aria-label', left + ' not opened yet');
  }
  function drawHome() {
    const profile = PROFILES[person];
    home.className = 'layer';
    const folder = ({ name, items, counted }, i) => h('button', { type: 'button', class: 'icon', 'aria-expanded': 'false', onclick: e => {
      if (home.classList.contains('wiggle')) return home.classList.remove('wiggle');
      fold(e.currentTarget.getAttribute('aria-expanded') === 'true' ? -1 : i);
    } },
    h('span', { class: 'tile folder' }, items.slice(0, 9).map(item => h('span', { class: 'mini', style: 'background:' + item.bg }, glyph(item.glyph, 11, '#fff', 2.4)))),
    h('span', { class: 'name' }, name), counted ? h('span', { class: 'badge' }) : null);
    // An open folder pushes the second row down, as it did on the old phones.
    const shelf = [...folders().map(folder), ...[profile.leetcode && 'leetcode', 'resume', 'room', 'lock'].filter(Boolean).map(key => icon(system(key)))];
    const pages = h('div', { class: 'pages', onclick: e => { if (!e.target.closest('button')) fold(-1); } },
      h('div', { class: 'icons main' }, shelf.slice(0, 4)),
      h('div', { class: 'fold' }, h('div')),
      h('div', { class: 'icons main' }, shelf.slice(4)),
      h('span', { html: '<svg class="notch" aria-hidden="true" width="30" height="15"><path d="M0 15L15 1l15 14z" fill="#3a4049"/></svg>' }).firstChild);
    // Holding a finger on the home screen makes the icons wiggle, until the next tap.
    let hold;
    const release = () => clearTimeout(hold);
    pages.addEventListener('pointerdown', () => { hold = setTimeout(() => {
      home.classList.add('wiggle'); moved = true;
      addEventListener('pointerup', () => setTimeout(() => { moved = false; }, 60), { once: true });
    }, 650); });
    ['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(type => pages.addEventListener(type, release));
    pages.addEventListener('contextmenu', e => e.preventDefault());
    const dock = ['about', profile.experience && 'experience', 'records', 'contact'].filter(Boolean);
    home.replaceChildren(bar(), pages, h('nav', { class: 'dock', 'aria-label': 'Dock' }, dock.map(key => icon(system(key)))));
    count(); tick();
  }
  function ask() {
    met[person] = true; memory.write();
    const total = projects().length;
    const answer = yes => { veil.remove(); [...home.children].forEach(node => { node.inert = false; }); if (yes) fold(0); };
    const ok = h('button', { type: 'button', onclick: () => answer(true) }, 'OK');
    const veil = h('div', { class: 'veil', onkeydown: e => { if (e.key === 'Escape') answer(false); } },
      h('div', { class: 'alert', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'alert-title', 'aria-describedby': 'alert-text' },
        h('h2', { id: 'alert-title' }, `“${PROFILES[person].name}” Would Like to Show You Some Projects`),
        h('p', { id: 'alert-text' }, `There are ${total} of them. No quiz afterwards.`),
        h('div', {}, h('button', { type: 'button', onclick: () => answer(false) }, 'Don’t Allow'), ok)));
    [...home.children].forEach(node => { node.inert = true; });
    home.append(veil); ok.focus({ preventScroll: true, focusVisible: false });
  }

  /* ---------- opening and closing apps ----------
     Each open app is a history entry, so the phone's own back button or
     gesture returns to the home screen instead of leaving the site. */
  function open(item, again) {
    current = item;
    if (item.project) { opened[person + '/' + item.key] = true; memory.write(); count(); }
    app.style.transform = '';
    app.setAttribute('aria-label', item.name);
    const back = h('button', { type: 'button', class: 'back', onclick: close, html: '<svg aria-hidden="true" width="80" height="34" viewBox="0 0 80 34"><defs><linearGradient id="back-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ea4c1"/><stop offset=".5" stop-color="#5877a2"/><stop offset=".51" stop-color="#476999"/><stop offset="1" stop-color="#4a6c9b"/></linearGradient></defs><path d="M14 1.5h59a5 5 0 0 1 5 5v21a5 5 0 0 1-5 5H14L1.5 17z" fill="url(#back-fill)" stroke="#2f4465"/></svg><span>Home</span>' });
    app.replaceChildren(bar(), h('header', { class: 'nav' + (item.key === 'about' ? ' leather' : '') }, back, h('h1', {}, item.name)),
      ...[item.project ? projectView(item) : item.story ? storyView(item) : VIEWS[item.key]()].flat());
    tick(); layers();
    if (!again) history.pushState({ app: item.key }, '');
  }
  function close() { if (history.state && history.state.app) history.back(); else shut(); }
  function shut() {
    if (!current) return;
    current = null;
    app.querySelectorAll('iframe').forEach(frame => frame.remove());
    layers();
    setTimeout(() => { if (!current) app.style.transform = ''; }, 340);
  }
  addEventListener('popstate', e => {
    const key = e.state && e.state.app;
    if (!key || !who) return shut();
    const item = SYSTEM[key] ? system(key) : folders().flatMap(folder => folder.items).find(entry => entry.key === key);
    if (item) open(item, true); else shut();
  });
  slide(app, {
    start: () => !!current,
    move(dx) { app.style.transition = 'none'; app.style.transform = `translateX(${Math.max(0, dx)}px)`; },
    end(dx) {
      app.style.transition = '';
      if (dx > 90) { app.style.transform = 'translateX(100%)'; close(); } else app.style.transform = '';
    }
  });

  /* ---------- views ---------- */
  function view(kind, ...kids) { return h('div', { class: 'view ' + kind }, h('div', { class: 'page' + (kind === 'pad' ? ' pad' : '') }, kids)); }
  function carousel(shots) {
    let at = 0;
    const strip = h('div', {}, shots.map(shot => h('img', { alt: shot.cap || 'Screenshot', decoding: 'async', draggable: 'false' })));
    const caption = h('p', { class: 'caption', 'aria-live': 'polite' }), dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, shots.map(() => h('i')));
    const frame = h('div', { class: 'shots', tabindex: shots.length > 1 ? '0' : null, role: 'group', 'aria-label': 'Screenshots', onkeydown: e => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step) { e.preventDefault(); go(at + step); }
    } }, strip);
    // Only the picture on screen and its neighbours are downloaded.
    function go(to) {
      at = Math.max(0, Math.min(shots.length - 1, to));
      [at, at + 1, at - 1].forEach(i => { const img = strip.children[i]; if (img && !img.src) img.src = shots[i].src; });
      strip.style.transform = `translateX(${-100 * at}%)`;
      caption.textContent = shots[at].cap || '';
      [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === at));
    }
    // Phone screenshots get a tall frame, wide ones a short one.
    strip.children[0].addEventListener('load', e => {
      const { naturalWidth: w, naturalHeight: tall } = e.target;
      const most = Math.min(430, innerHeight * .6);
      frame.style.height = Math.round(Math.min(most, frame.clientWidth * tall / w)) + 'px';
    });
    slide(frame, {
      move(dx) {
        const edge = (at === 0 && dx > 0) || (at === shots.length - 1 && dx < 0);
        strip.style.transition = 'none'; strip.style.transform = `translateX(calc(${-100 * at}% + ${edge ? dx * .3 : dx}px))`;
      },
      end(dx) { strip.style.transition = ''; go(at + (dx < -45 ? 1 : dx > 45 ? -1 : 0)); }
    });
    go(0);
    return [frame, caption, shots.length > 1 ? dots : h('div', { class: 'dots' })];
  }
  const linkRow = link => h('a', { class: 'cell row', href: link.href, ...out }, h('b', {}, link.label));
  function projectView({ project, bg, glyph: art }) {
    return view('', project.shots.length ? carousel(project.shots) : h('span', { class: 'tile big', style: 'background:' + bg }, glyph(art, 74, '#fff', 1.6)),
      h('div', { class: 'group' }, LOOK[project.id] && LOOK[project.id][0] !== project.name ? h('div', { class: 'cell' }, h('h2', {}, project.name)) : null, h('p', { class: 'cell', html: project.blurb })),
      h('div', { class: 'group' }, h('p', { class: 'cell row' }, h('b', {}, 'Status'), h('span', {}, project.info)),
        h('p', { class: 'cell row' }, h('b', {}, 'Built with'), h('span', {}, project.stack.join(', ')))),
      project.links.length ? h('div', { class: 'group' }, project.links.map(linkRow)) : null);
  }
  function storyView({ story, bg, glyph: art }) {
    pictures = [];
    const page = new DOMParser().parseFromString(story.build(), 'text/html').body, shots = pictures;
    return view('', shots.length ? carousel(shots) : h('span', { class: 'tile big', style: 'background:' + bg }, glyph(art, 74, '#fff', 1.6)),
      h('div', { class: 'group' }, [...page.querySelectorAll('p')].map(node => h('p', { class: 'cell', html: node.innerHTML }))));
  }
  // The profile's contact document, as { label, text, href }.
  const contacts = () => [...documentOf(person, 'contact').querySelectorAll('p')].filter(p => p.querySelector('strong') && p.querySelector('a'))
    .map(p => ({ label: p.querySelector('strong').textContent, text: p.querySelector('a').textContent, href: p.querySelector('a').getAttribute('href') }));
  let solved = null; // LeetCode numbers, kept once fetched

  const VIEWS = {
    about() {
      const page = documentOf(person, 'about');
      // Peter the Anteater and the rules belong to the Macintosh window.
      page.querySelectorAll('hr, svg, .peter-wrap').forEach(node => node.remove());
      const lines = [...page.querySelectorAll('h2, h3, p')].map(node =>
        h(node.tagName === 'P' ? 'p' : 'h2', { html: node.innerHTML }));
      return view('notes', h('p', { class: 'date' }, new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })), lines);
    },
    experience() {
      const profile = PROFILES[person];
      const school = [...documentOf(person, 'experience').querySelectorAll('h3')].find(node => node.textContent === 'Education');
      return view('pad', (profile.jobs || []).map(job => h('div', { class: 'group' },
        h('div', { class: 'cell' }, h('h2', {}, job.company), job.role, h('br'), h('span', { class: 'when' }, job.when)),
        job.story.map(text => h('p', { class: 'cell' }, text)),
        job.gallery ? h('div', { class: 'cell', style: 'padding:0' }, carousel(profile[job.gallery[0]])) : null,
        (job.links || []).map(linkRow))),
      school ? h('div', { class: 'group' }, h('div', { class: 'cell' }, h('h2', {}, 'Education'), school.nextElementSibling.textContent)) : null);
    },
    contact() {
      const ways = contacts();
      const { short, half } = clockText();
      const talk = h('div', { class: 'page', 'aria-live': 'polite' }, h('p', { class: 'stamp' }, `Today ${short} ${half}`), HELLO[person].map(text => h('p', { class: 'bubble' }, text)));
      const scroller = h('div', { class: 'view messages' }, talk);
      const say = node => { talk.append(node); scroller.scrollTop = scroller.scrollHeight; };
      const send = (way, e) => {
        e.currentTarget.disabled = true;
        say(h('p', { class: 'bubble mine' }, way.label + ', please'));
        const typing = h('p', { class: 'bubble typing', 'aria-label': 'Typing' }, h('i'), h('i'), h('i'));
        say(typing);
        setTimeout(() => {
          typing.replaceWith(h('a', { class: 'bubble', href: way.href, ...(way.href.startsWith('mailto:') ? {} : out) }, way.text));
          scroller.scrollTop = scroller.scrollHeight;
        }, 1100);
      };
      return [scroller, h('div', { class: 'replies' }, ways.map(way => h('button', { type: 'button', onclick: e => send(way, e) }, way.label)))];
    },
    leetcode() {
      const site = contacts().find(way => way.label === 'LeetCode');
      const stats = h('div', { 'aria-live': 'polite' });
      const note = text => stats.replaceChildren(h('div', { class: 'group' }, h('p', { class: 'cell' }, text)));
      const show = data => stats.replaceChildren(
        h('p', { class: 'total' }, h('b', {}, data.total), 'problems solved'),
        h('div', { class: 'group' }, [['Easy', data.easy, '#3f9c28'], ['Medium', data.medium, '#d98a10'], ['Hard', data.hard, '#c22020']].map(([label, count, ink]) =>
          h('div', { class: 'cell level' }, h('b', {}, label), h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${data.total ? count / data.total * 100 : 0}%;background-color:${ink}` })), h('span', {}, count)))),
        h('div', { class: 'group' }, h('p', { class: 'cell row' }, h('b', {}, 'Global ranking'), h('span', {}, data.ranking ? '#' + Number(data.ranking).toLocaleString('en-US') : '—'))));
      if (solved) show(solved);
      else {
        note('Fetching live stats…');
        fetch('/api/leetcode').then(reply => reply.ok ? reply.json() : Promise.reject(new Error(reply.status)))
          .then(data => { if (data.error) throw new Error(data.error); solved = data; show(data); })
          .catch(() => note('Couldn’t reach LeetCode right now. Try again shortly.'));
      }
      return view('pad', stats, site ? h('div', { class: 'group' }, linkRow({ label: 'Open LeetCode', href: site.href })) : null);
    },
    records() {
      const songs = PROFILES[person].nowPlaying;
      let at = 0;
      const covers = songs.map((song, i) => h('button', { type: 'button', class: 'cover', 'aria-label': song.title, onclick: () => go(i) }));
      const words = h('p', { class: 'song', 'aria-live': 'polite' }), player = h('div', { class: 'player' });
      function lay(shift) {
        covers.forEach((cover, i) => {
          const o = i - at + shift, q = Math.max(-1, Math.min(1, o)), near = Math.abs(o) < 4.5;
          cover.style.visibility = near ? '' : 'hidden';
          if (!near) return;
          if (!cover.dataset.art) { cover.dataset.art = '1'; cover.style.backgroundImage = `url("${songs[i].art}")`; }
          cover.style.zIndex = 20 - Math.round(Math.abs(o) * 2);
          cover.style.transform = `translateX(${q * 92 + (o - q) * 52}px) translateZ(${-Math.abs(q) * 110}px) rotateY(${-q * 62}deg)`;
        });
      }
      function go(to) {
        const next = Math.max(0, Math.min(songs.length - 1, to)), song = songs[next];
        if (next !== at || !words.firstChild) {
          words.replaceChildren(h('b', {}, song.title), song.artist);
          // Spotify is only contacted for sound once the visitor asks to play.
          player.replaceChildren(h('button', { type: 'button', class: 'blue', onclick: () => {
            const id = song.url.match(/track\/([A-Za-z0-9]+)/)[1];
            player.replaceChildren(h('iframe', { title: 'Spotify player: ' + song.title, src: `https://open.spotify.com/embed/track/${id}?theme=0`, allow: 'autoplay; clipboard-write; encrypted-media' }));
          } }, 'Play on Spotify'));
        }
        at = next; lay(0);
      }
      const shelf = h('div', { class: 'view records' }, h('div', { class: 'covers' }, covers), words, player);
      slide(shelf, {
        move(dx) { covers.forEach(cover => { cover.style.transition = 'none'; }); lay(dx / 110); },
        end(dx) { covers.forEach(cover => { cover.style.transition = ''; }); go(at + (Math.round(-dx / 110) || (dx < -45 ? 1 : dx > 45 ? -1 : 0))); }
      });
      go(0);
      return shelf;
    },
    resume() {
      const href = documentOf(person, 'resume').querySelector('a[href$=".pdf"]').getAttribute('href');
      // The page picture sits next to the PDF; tests/phone.cjs fails if it is out of date.
      const paper = h('div', { class: 'view paper' });
      const sheet = h('button', { type: 'button', 'aria-label': 'Zoom the résumé', 'aria-pressed': 'false', onclick: () => {
        sheet.setAttribute('aria-pressed', String(paper.classList.toggle('zoomed')));
      } }, h('img', { src: href.replace(/\.pdf$/, '.webp'), alt: 'Résumé of ' + PROFILES[person].fullName, width: 1313, height: 1700, draggable: 'false' }));
      paper.append(sheet);
      // While zoomed, sideways drags move the page instead of going back.
      paper.addEventListener('pointerdown', e => { if (paper.classList.contains('zoomed')) e.stopPropagation(); });
      return [paper, h('div', { class: 'toolbar' }, h('a', { class: 'blue', href, download: href.split('/').pop(), ...out }, 'Download PDF'))];
    }
  };

  drawHome(); layers(); tick();
  // The room locks the phone each time it is picked up. Escape leaves the open app, then the phone.
  window.PhoneLock = signOut;
  if (ROOM) addEventListener('keydown', e => { if (e.key === 'Escape' && !e.target.closest('.veil')) { if (current) close(); else ROOM.exitPhone(); } });
  setInterval(tick, 5000);
}());
