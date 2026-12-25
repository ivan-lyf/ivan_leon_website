// Vercel serverless function: the current weather near the visitor, for the sky
// outside the room. Vercel already knows roughly where a connection comes from,
// so the browser never asks for a location. The position is rounded to about
// 10 km before it goes to Open-Meteo (no key needed), and never stored. Only the
// name of the city goes back to the visitor, for the corner of their room.
const round = (value) => Math.round(value * 10) / 10;

// WMO weather codes -> how hard it is raining or snowing, from 0 to 1.
const RAIN = { 51: .2, 53: .3, 55: .45, 56: .3, 57: .45, 61: .45, 63: .7, 65: 1, 66: .5, 67: .9, 80: .5, 81: .75, 82: 1, 95: .9, 96: 1, 99: 1 };
const SNOW = { 71: .4, 73: .7, 75: 1, 77: .35, 85: .5, 86: 1 };
// Where people read the weather in Fahrenheit.
const FAHRENHEIT = new Set(["US", "BS", "BZ", "KY", "LR", "PW", "FM", "MH", "PR", "GU", "VI", "AS", "MP"]);
const cityOf = (header) => {
  try { return decodeURIComponent(header || "").trim().slice(0, 60) || null; } catch (_) { return null; }
};
const hourOf = (stamp) => {
  const time = /T(\d\d):(\d\d)/.exec(stamp || "");
  return time ? Number(time[1]) + Number(time[2]) / 60 : null;
};

module.exports = async function handler(req, res) {
  const lat = parseFloat(req.headers["x-vercel-ip-latitude"]);
  const lon = parseFloat(req.headers["x-vercel-ip-longitude"]);
  res.setHeader("Cache-Control", "private, max-age=900");
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) { res.status(404).json({ error: "location unknown" }); return; }
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${round(lat)}&longitude=${round(lon)}` +
      "&current=weather_code,cloud_cover,temperature_2m&daily=sunrise,sunset&forecast_days=1&timezone=auto",
      { signal: AbortSignal.timeout(5000) }
    );
    if (!r.ok) throw new Error("status " + r.status);
    const { current, daily } = await r.json();
    const code = current.weather_code;
    res.status(200).json({
      cloud: current.cloud_cover / 100,
      rain: RAIN[code] || 0,
      snow: SNOW[code] || 0,
      fog: code === 45 || code === 48 ? 1 : 0,
      storm: code >= 95 ? 1 : 0,
      sunrise: hourOf(daily.sunrise[0]),
      sunset: hourOf(daily.sunset[0]),
      city: cityOf(req.headers["x-vercel-ip-city"]),
      celsius: current.temperature_2m,
      fahrenheit: FAHRENHEIT.has(req.headers["x-vercel-ip-country"]),
    });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "weather fetch failed" });
  }
};
