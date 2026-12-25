/* The touch phone: who is pointed to it, and that everything it shows exists.
 * Gestures and layout are checked in a browser.
 * Run: node tests/phone.cjs
 */
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Which visitors index.html sends to phone.html.
const head = read('index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
function visit({ search = '', coarse, width, height, host = 'ivanluo.xyz' }) {
  let sentTo = null;
  const window = {};
  vm.runInNewContext(head, {
    window, URLSearchParams, Math, screen: { width, height },
    location: { search, hash: '', hostname: host, replace: to => { sentTo = to; } },
    matchMedia: query => ({ matches: query === '(pointer: coarse)' && coarse }),
    document: { title: '', documentElement: { style: {}, classList: { add() {} } }, querySelector: () => ({}) }
  });
  return { sentTo, mode: window.ROOM_MODE, onPhone: window.ON_PHONE };
}
const phone = { coarse: true, width: 390, height: 844 }, tablet = { coarse: true, width: 820, height: 1180 }, desk = { coarse: false, width: 1440, height: 900 };
assert.deepEqual(visit(phone), { sentTo: null, mode: 'penthouse', onPhone: true }, 'phones get the room, and its suggestion');
assert.equal(visit({ ...phone, width: 844, height: 390 }).onPhone, true, 'sideways phones too');
assert.equal(visit({ ...phone, search: '?scene=phone&as=leon' }).sentTo, 'phone.html?scene=phone&as=leon', 'keeps the query');
assert.equal(visit({ ...phone, search: '?scene=desktop' }).mode, 'desktop');
assert.deepEqual(visit(desk), { sentTo: null, mode: 'penthouse', onPhone: false });
assert.equal(visit(tablet).onPhone, false);
assert.equal(visit({ ...desk, search: '?scene=phone' }).sentTo, 'phone.html?scene=phone');

// Everything the phone reads from the profiles.
const window = {};
let pictures = [];
const context = vm.createContext({ window, galleryHTML: shots => { pictures.push(...shots); return ''; }, document: { addEventListener() {} }, fetch: () => new Promise(() => {}), setTimeout, console });
['ivan/profile.js', 'leon/profile.js'].forEach(file => vm.runInContext(read(file), context, { filename: file }));
const source = read('shared/phone.js');
const looks = source.slice(source.indexOf('const LOOK'), source.indexOf('const SYSTEM'));
const exists = file => assert.ok(fs.existsSync(path.join(root, file)), 'missing ' + file);
for (const [id, other] of [['ivan', 'leon'], ['leon', 'ivan']]) {
  const profile = window.PROFILES[id], next = window.PROFILES[other];
  for (const project of profile.projects) {
    assert.ok(looks.includes(`'${project.id}':`), `give ${project.id} an icon in LOOK (shared/phone.js)`);
    assert.ok(Array.isArray(project.stack) && Array.isArray(project.links) && project.info && project.blurb, project.id);
    project.shots.forEach(shot => exists(shot.src));
  }
  for (const folder of profile.icons.filter(icon => icon.items)) for (const item of folder.items) {
    assert.ok(looks.includes(`'${item.id}':`), `give ${item.id} an icon in LOOK (shared/phone.js)`);
    pictures = [];
    assert.match(item.build(), /<p/);
    pictures.forEach(shot => exists(shot.src));
  }
  if (profile.leetcode) assert.match(profile.contact(profile, next), /<strong>LeetCode<\/strong>/);
  for (const job of profile.jobs || []) if (job.gallery) profile[job.gallery[0]].forEach(shot => exists(shot.src));
  assert.match(profile.about(profile, next), /<h2>/);
  assert.match(profile.resume(profile, next), /href="[^"]+\.pdf"/);
  if (profile.experience) {
    assert.ok(profile.jobs.length, id + ' needs jobs for the Experience app');
    assert.match(profile.experience(profile, next), /<h3>Education<\/h3>/);
  }
  assert.match(profile.contact(profile, next), /<strong>Email<\/strong><br><a href="mailto:/);
  profile.nowPlaying.forEach(song => { assert.match(song.url, /track\/[A-Za-z0-9]+/); assert.ok(song.art, song.title); });
}
['morning', 'noon', 'night'].forEach(time => exists(`shared/assets/phone/room-${time}.webp`));

// The résumé picture is made from the PDF. After changing a PDF, export page one again
// as a 1313 x 1700 .webp beside it, then update its hash here.
const PICTURED = {
  'ivan/assets/resume/Ivan_Luo_Resume.pdf': '49b2a0dc711f0fc5481c6392ab1605a93ab8bb9f16ae7c911a60b4c0237bd7f4',
  'leon/assets/resume/Leon_Resume.pdf': '622f8aabb64e55b5cf0b31e9f58df67448ded05ea9dd8b51dea3e1c2dd449dfb'
};
for (const [pdf, hash] of Object.entries(PICTURED)) {
  exists(pdf.replace(/\.pdf$/, '.webp'));
  const now = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, pdf))).digest('hex');
  assert.equal(now, hash, `${pdf} changed: export its .webp picture again, then update PICTURED in tests/phone.cjs`);
}
console.log('phone: ok');
