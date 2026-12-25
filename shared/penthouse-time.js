/* What the sky outside is doing: the visitor's own clock, and the weather near them.
 *
 * The time comes from their computer. The weather comes from /api/weather, which
 * places them roughly by the address of their connection, so the browser never
 * has to ask for their location. Without an answer the authored looks stand in:
 * dry days and rainy nights.
 *
 * The light runs through six authored frames (FRAMES, in the order of the day),
 * pinned to sunrise and sunset. sky() names the two frames either side of a moment and how
 * far it is between them; the city and the room blend their own settings.
 *
 * To look at one directly: ?time=morning|noon|night, ?time=18:30, and
 * ?weather=clear|cloudy|rain|storm|snow|fog.
 */
(function () {
  'use strict';
  const NAMES = ['morning', 'noon', 'night'];
  const FRAMES = ['night', 'dawn', 'morning', 'noon', 'evening', 'dusk'];
  const UNKNOWN = { known: 0, cloud: .45, rain: 0, snow: 0, fog: 0, storm: 0, sunrise: 6.5, sunset: 18 };
  const PRESETS = {
    clear: { cloud: .08 }, cloudy: { cloud: 1 }, rain: { cloud: 1, rain: .7 },
    storm: { cloud: 1, rain: 1, storm: 1 }, snow: { cloud: .95, snow: .8 }, fog: { cloud: .8, fog: 1 }
  };
  const KEY = 'penthouse-weather-v1', FRESH_MS = 20 * 60000;
  const search = new URLSearchParams(location.search), asked = search.get('time');
  const pinned = NAMES.includes(asked) ? asked : null;
  const typed = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(asked || '');
  const preset = Object.prototype.hasOwnProperty.call(PRESETS, search.get('weather')) ? PRESETS[search.get('weather')] : null;
  const clamp = value => Math.min(1, Math.max(0, value));

  function hourNow() {
    if (typed) return Number(typed[1]) + Number(typed[2]) / 60;
    const now = new Date(); return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  }
  // Accept only what the scene can use; anything else keeps the stand-in value.
  function clean(reply) {
    const out = Object.assign({}, UNKNOWN, { known: 1 });
    for (const key of ['cloud', 'rain', 'snow', 'fog', 'storm']) if (Number.isFinite(reply?.[key])) out[key] = clamp(reply[key]);
    const { sunrise, sunset } = reply || {};
    // Near the poles, or when the clock and the connection disagree, there may be no usable day.
    if (sunrise >= 0 && sunset <= 24 && sunset - sunrise > 2) Object.assign(out, { sunrise, sunset });
    return out;
  }
  let latest = null;
  function saved() {
    try { latest = latest || JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (_) {}
    return latest && Date.now() - latest.at < FRESH_MS ? latest.reply : null;
  }
  const remembered = () => { const reply = saved(); return reply ? clean(reply) : null; };
  // "London, 8°C", or nothing when either half is unknown.
  function place() {
    const { city, celsius, fahrenheit } = saved() || {};
    if (typeof city !== 'string' || !city || !Number.isFinite(celsius)) return '';
    const degrees = Math.round(fahrenheit ? celsius * 9 / 5 + 32 : celsius);
    return `${city}, ${String(degrees === 0 ? 0 : degrees).replace('-', '−')}°${fahrenheit ? 'F' : 'C'}`;
  }
  function conditions() {
    if (preset) return clean(preset);
    return pinned ? Object.assign({}, UNKNOWN) : remembered() || Object.assign({}, UNKNOWN);
  }
  // Resolves to fresh conditions, or null when there is nothing new to show.
  async function load() {
    if (preset || pinned || remembered()) return null;
    try {
      const reply = await fetch('/api/weather', { signal: AbortSignal.timeout?.(6000) });
      if (!reply.ok) return null;
      const body = await reply.json();
      latest = { at: Date.now(), reply: body };
      try { sessionStorage.setItem(KEY, JSON.stringify(latest)); } catch (_) {}
      return clean(body);
    } catch (_) { return null; }
  }

  function sky(weather = conditions(), hour = hourNow()) {
    const { sunrise, sunset } = weather, day = sunset - sunrise, twilight = Math.min(1.1, (24 - day) / 3);
    const stops = [
      [sunrise - twilight, 0], [sunrise, 1], [sunrise + day * .16, 2], [sunrise + day * .42, 3],
      [sunset - day * .30, 3], [sunset - day * .10, 4], [sunset + twilight * .25, 5], [sunset + twilight, 0]
    ];
    let from = 'night', to = 'night', mix = 0;
    if (pinned) from = to = pinned;
    else for (let i = 1; i < stops.length; i++) {
      if (hour < stops[i - 1][0] || hour >= stops[i][0]) continue;
      from = FRAMES[stops[i - 1][1]]; to = FRAMES[stops[i][1]];
      const t = (hour - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]); mix = t * t * (3 - 2 * t);
    }
    const nearest = mix < .5 ? from : to;
    // The stills (loading screen, phone wallpaper) and the page's shading exist in three lights.
    const name = nearest === 'dusk' ? 'night' : nearest === 'dawn' || nearest === 'evening' ? 'morning' : nearest;
    const dark = (from === 'night' ? 1 - mix : 0) + (to === 'night' ? mix : 0), guess = 1 - weather.known;
    return {
      name, from, to, mix,
      cloud: weather.cloud, snow: weather.snow, fog: weather.fog,
      rain: Math.max(weather.rain, guess * dark), storm: Math.max(weather.storm, guess * dark),
      // How far the weather departs from the authored frames: -1 clear, 0 as authored, 1 overcast.
      cover: guess >= 1 ? 0 : (weather.cloud < .45 ? weather.cloud / .45 - 1 : (weather.cloud - .45) / .55) * (1 - guess)
    };
  }
  const now = () => sky().name;
  const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map(key => [key, a[key] + (b[key] - a[key]) * t]));
  window.PenthouseTime = { NAMES, FRAMES, now, sky, conditions, place, load, blend, FRESH_MS };
}());
