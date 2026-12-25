// The clock and weather behind the view, and the serverless reply that feeds them.
// Run: node tests/sky.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../shared/penthouse-time.js'), 'utf8');
const handler = require('../api/weather.js');

function open(search = '', { reply, fail } = {}) {
  const store = {}; let calls = 0;
  const window = {};
  vm.runInNewContext(source, { window, URLSearchParams, AbortSignal, location: { search }, console,
    sessionStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    fetch: async () => { calls++; if (fail) throw new Error('offline'); return { ok: true, json: async () => reply }; } });
  return Object.assign(window.PenthouseTime, { calls: () => calls });
}
const reply = { cloud: 1, rain: .7, snow: 0, fog: 0, storm: 0, sunrise: 8, sunset: 16 };

async function weather(headers, response) {
  const real = global.fetch, out = { headers: {} }; let url = null;
  global.fetch = async address => { url = address; return response; };
  const res = { setHeader(k, v) { out.headers[k] = v; }, status(code) { out.code = code; return this; }, json(body) { out.body = body; } };
  try { await handler({ headers }, res); } finally { global.fetch = real; }
  return Object.assign(out, { url });
}

(async () => {
  // Every authored look can be pinned, exactly.
  for (const name of ['morning', 'noon', 'night']) {
    const s = open('?time=' + name).sky();
    assert.deepEqual([s.name, s.from, s.to, s.cover, s.rain], [name, name, name, 0, name === 'night' ? 1 : 0]);
  }
  // The day has no jumps: neighbouring minutes stay on touching frames, with small steps.
  const time = open(), base = time.conditions();
  const weights = hour => { const s = time.sky(base, hour), w = {}; w[s.from] = 1 - s.mix; w[s.to] = (w[s.to] || 0) + s.mix; if (s.from === s.to) w[s.from] = 1; return w; };
  for (let minute = 1; minute < 1440; minute++) {
    const a = weights((minute - 1) / 60), b = weights(minute / 60);
    for (const frame of time.FRAMES) assert(Math.abs((a[frame] || 0) - (b[frame] || 0)) < .06, `jump at minute ${minute}`);
  }
  assert.equal(time.sky(base, 0).name, 'night'); assert.equal(time.sky(base, 12).name, 'noon'); assert.equal(time.sky(base, 23.9).name, 'night');
  // Real weather replaces the stand-in, including its rainy night; one request, then remembered.
  const live = open('', { reply }), got = await live.load();
  assert.equal(got.sunrise, 8); assert.equal(await live.load(), null); assert.equal(live.calls(), 1);
  assert.equal(live.sky(live.conditions(), 12).rain, .7);
  const clear = Object.assign({}, live.conditions(), { cloud: 0, rain: 0 });
  assert.equal(live.sky(clear, 1).rain, 0); assert.equal(live.sky(clear, 1).cover, -1);
  // The corner line needs both halves, and shows nothing otherwise.
  const placed = async extra => { const t = open('', { reply: Object.assign({}, reply, extra) }); await t.load(); return t.place(); };
  assert.equal(await placed({ city: 'London', celsius: 7.6 }), 'London, 8°C');
  assert.equal(await placed({ city: 'Boston', celsius: -5, fahrenheit: true }), 'Boston, 23°F');
  assert.equal(await placed({ city: 'Oslo', celsius: -.3 }), 'Oslo, 0°C'); assert.equal(await placed({ city: 'Oslo', celsius: -4.2 }), 'Oslo, −4°C');
  assert.equal(await placed({ celsius: 7 }), ''); assert.equal(await placed({ city: 'London' }), ''); assert.equal(open().place(), '');
  // Failure and nonsense both leave a usable sky.
  assert.equal(await open('', { fail: true }).load(), null);
  const odd = await open('', { reply: { cloud: 9, rain: 'x', sunrise: 5, sunset: 5 } }).load();
  assert.deepEqual([odd.cloud, odd.rain, odd.sunrise, odd.sunset], [1, 0, 6.5, 18]);

  const ok = { ok: true, json: async () => ({ current: { weather_code: 95, cloud_cover: 80, temperature_2m: 4 }, daily: { sunrise: ['2026-12-25T08:05'], sunset: ['2026-12-25T15:55'] } }) };
  const sent = await weather({ 'x-vercel-ip-latitude': '51.5074', 'x-vercel-ip-longitude': '-0.1278', 'x-vercel-ip-city': 'S%C3%A3o%20Paulo', 'x-vercel-ip-country': 'BR' }, ok);
  assert.equal(sent.code, 200); assert.equal(sent.body.storm, 1); assert.deepEqual([sent.body.city, sent.body.celsius, sent.body.fahrenheit], ['São Paulo', 4, false]); assert(Math.abs(sent.body.sunrise - 8.083) < .01);
  assert(sent.url.includes('latitude=51.5&longitude=-0.1&'), 'only a rounded position leaves the server');
  assert(!JSON.stringify(sent.body).includes('51.5')); assert(sent.headers['Cache-Control'].startsWith('private'));
  const nowhere = await weather({}, ok); assert.equal(nowhere.code, 404); assert.equal(nowhere.url, null);
  assert.equal((await weather({ 'x-vercel-ip-latitude': '1', 'x-vercel-ip-longitude': '1' }, { ok: false, status: 500 })).code, 502);
  console.log('PASS sky: pinned looks, continuous day, live and missing weather, rounded private location.');
})().catch(error => { console.error(error); process.exit(1); });
