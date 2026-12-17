/* Penthouse sound: everything is synthesized with Web Audio, so there are no
 * audio files or licences. A rain-on-glass bed and a low city hum loop
 * underneath; one-shot voices (whale call, siren, thunder, key clicks, a
 * passing spinner) are built on demand. Nothing plays before the visitor's
 * first gesture (autoplay policy). The whole mix is low-passed while the
 * visitor is on the computer, and ducks under the record player.
 * API: window.PenthouseAudio.{unlock, setMuted, toggle, isMuted, setMuffle,
 *      setDuck, whaleCall, siren, thunder, keyClick, whoosh, wipe}
 */
(function () {
  'use strict';
  const KEY = 'penthouse-sound';
  const BED = 0.16;
  let ctx = null, master = null, muffle = null, duck = null, bedGain = null, started = false;
  let muted = false; try { muted = localStorage.getItem(KEY) === 'off'; } catch (_) {}
  const listeners = new Set();
  let noise = null, wipeVoice = null, lastClick = 0, whooshTimer = 0;

  function noiseBuffer(seconds, brown) {
    const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) { last = (last + w * .02) * .997; d[i] = last * 3.2; } else d[i] = w;
      }
      // Crossfade the tail into the head so the loop has no click.
      const fade = Math.floor(ctx.sampleRate * .5);
      for (let i = 0; i < fade; i++) { const t = i / fade; d[i] = d[i] * t + d[len - fade + i] * (1 - t); }
    }
    return buf;
  }
  function loop(buffer) { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopEnd = buffer.duration - .5; s.start(); return s; }
  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = .5;
    duck = ctx.createGain(); duck.gain.value = 1;
    master.connect(duck); duck.connect(muffle); muffle.connect(ctx.destination);
    noise = noiseBuffer(4, false);
    bedGain = ctx.createGain(); bedGain.gain.value = 1; bedGain.connect(master);

    // Rain on the glass: band-limited white noise with a slow, uneven swell.
    const rain = loop(noise), rainHp = ctx.createBiquadFilter(), rainLp = ctx.createBiquadFilter(), rainGain = ctx.createGain();
    rainHp.type = 'highpass'; rainHp.frequency.value = 900; rainLp.type = 'lowpass'; rainLp.frequency.value = 5200;
    rainGain.gain.value = .32; rain.connect(rainHp); rainHp.connect(rainLp); rainLp.connect(rainGain); rainGain.connect(bedGain);
    const swell = ctx.createOscillator(), swellAmt = ctx.createGain(); swell.frequency.value = .07; swellAmt.gain.value = .08;
    swell.connect(swellAmt); swellAmt.connect(rainGain.gain); swell.start();
    // Heavier droplets: sparse filtered ticks.
    (function tick() {
      if (!ctx) return;
      if (started && !muted && ctx.state === 'running') drop();
      setTimeout(tick, 40 + Math.random() * 140);
    })();

    // City hum: brown noise far below, plus a faint mains-like drone.
    const hum = loop(noiseBuffer(6, true)), humLp = ctx.createBiquadFilter(), humGain = ctx.createGain();
    humLp.type = 'lowpass'; humLp.frequency.value = 170; humGain.gain.value = .9;
    hum.connect(humLp); humLp.connect(humGain); humGain.connect(bedGain);
    [[49, .035], [98.3, .018]].forEach(([f, g]) => {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = f; og.gain.value = g; o.connect(og); og.connect(bedGain); o.start();
    });
    scheduleWhoosh();
  }
  function drop() {
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 2400 + Math.random() * 3400; bp.Q.value = 6;
    const t = ctx.currentTime, v = .05 + Math.random() * .08;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .035);
    s.connect(bp); bp.connect(g);
    if (p) { p.pan.value = Math.random() * 1.6 - .8; g.connect(p); p.connect(bedGain); } else g.connect(bedGain);
    s.start(t, Math.random() * 3, .05);
  }
  function scheduleWhoosh() {
    clearTimeout(whooshTimer);
    whooshTimer = setTimeout(() => { if (started && !muted) whoosh(Math.random() * 1.6 - .8, .35); scheduleWhoosh(); }, 7000 + Math.random() * 11000);
  }
  function fade(v, secs) {
    if (!master) return;
    const t = ctx.currentTime; master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(v, t + secs);
  }
  function emit() { listeners.forEach(fn => { try { fn(!muted); } catch (_) {} }); }
  function unlock() {
    if (!started) { started = true; build(); }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!muted) fade(BED, 2.5);
  }
  function setMuted(m) {
    muted = !!m; try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch (_) {}
    if (!muted) unlock(); else fade(0, .5);
    emit();
  }
  function ready() { return started && !muted && ctx && ctx.state === 'running'; }
  function voice(gain) { const g = ctx.createGain(); g.gain.value = gain; g.connect(master); return g; }

  // A low, gliding humpback call with slow vibrato and a long synthetic tail.
  function whaleCall() {
    if (!ready()) return;
    const t = ctx.currentTime, out = voice(0), verb = ctx.createConvolver();
    const len = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    verb.buffer = ir; const wet = ctx.createGain(); wet.gain.value = .6; verb.connect(wet); wet.connect(master);
    [[1, 0], [2.01, .22]].forEach(([mul, level], idx) => {
      const o = ctx.createOscillator(), og = ctx.createGain(), vib = ctx.createOscillator(), vibAmt = ctx.createGain();
      o.type = idx ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(140 * mul, t); o.frequency.exponentialRampToValueAtTime(260 * mul, t + 1.1);
      o.frequency.exponentialRampToValueAtTime(95 * mul, t + 3.4);
      vib.frequency.value = 5.2; vibAmt.gain.value = 6 * mul; vib.connect(vibAmt); vibAmt.connect(o.frequency);
      og.gain.value = idx ? level : 1; o.connect(og); og.connect(out); og.connect(verb);
      o.start(t); vib.start(t); o.stop(t + 3.8); vib.stop(t + 3.8);
    });
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(.55, t + .35);
    out.gain.setValueAtTime(.55, t + 2.6); out.gain.linearRampToValueAtTime(0, t + 3.7);
  }
  // A distant two-tone pursuit siren, panned across.
  function siren(seconds) {
    if (!ready()) return;
    const t = ctx.currentTime, dur = seconds || 6, o = ctx.createOscillator(), lfo = ctx.createOscillator(), amt = ctx.createGain();
    const bp = ctx.createBiquadFilter(), g = voice(0), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.type = 'sawtooth'; o.frequency.value = 760; lfo.type = 'square'; lfo.frequency.value = 1.6; amt.gain.value = 170;
    lfo.connect(amt); amt.connect(o.frequency); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 1.4;
    o.connect(bp);
    if (p) { bp.connect(p); p.connect(g); p.pan.setValueAtTime(-.8, t); p.pan.linearRampToValueAtTime(.8, t + dur); } else bp.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.045, t + .8); g.gain.setValueAtTime(.045, t + dur - 1.5); g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
    // Returns a stop() that fades the siren out right away.
    return () => {
      if (!ctx) return; const n = ctx.currentTime;
      try { g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, .06); o.stop(n + .35); lfo.stop(n + .35); } catch (_) {}
    };
  }
  function thunder(strength) {
    if (!ready()) return;
    const t = ctx.currentTime + .25 + Math.random() * .8, s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = voice(0);
    s.buffer = noiseBuffer(3, true); lp.type = 'lowpass'; lp.frequency.value = 260; s.connect(lp); lp.connect(g);
    const v = .35 + .5 * Math.min(1, strength || 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .08); g.gain.exponentialRampToValueAtTime(.001, t + 2.8);
    s.start(t); s.stop(t + 3);
  }
  // Mechanical key: a short click with a lower thock.
  function keyClick() {
    if (!ready()) return;
    const now = performance.now(); if (now - lastClick < 25) return; lastClick = now;
    const t = ctx.currentTime, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = voice(0);
    s.buffer = noise; hp.type = 'bandpass'; hp.frequency.value = 3200 + Math.random() * 900; hp.Q.value = 2.2; s.connect(hp); hp.connect(g);
    g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.0001, t + .03); s.start(t, Math.random() * 3, .04);
    const o = ctx.createOscillator(), og = voice(0); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + .05);
    o.connect(og); og.gain.setValueAtTime(.05, t); og.gain.exponentialRampToValueAtTime(.0001, t + .06); o.start(t); o.stop(t + .07);
  }
  function whoosh(pan, level) {
    if (!ready()) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = voice(0), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.buffer = noise; bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(1400, t + 1.1); bp.frequency.exponentialRampToValueAtTime(240, t + 2.4);
    s.connect(bp);
    if (p) { p.pan.setValueAtTime(pan || 0, t); p.pan.linearRampToValueAtTime(-(pan || 0), t + 2.4); bp.connect(p); p.connect(g); } else bp.connect(g);
    const v = .12 * (level == null ? 1 : level);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 1); g.gain.linearRampToValueAtTime(0, t + 2.4);
    s.start(t, Math.random(), 2.5);
  }
  // Finger on wet glass: a soft continuous squeak while wiping.
  function wipe(active) {
    if (!ready()) return;
    if (!wipeVoice) {
      const s = loop(noise), bp = ctx.createBiquadFilter(), g = voice(0);
      bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 9; s.connect(bp); bp.connect(g); wipeVoice = { g, bp };
    }
    const t = ctx.currentTime; wipeVoice.g.gain.setTargetAtTime(active ? .05 : 0, t, .05);
    if (active) wipeVoice.bp.frequency.setTargetAtTime(2200 + Math.random() * 900, t, .08);
  }
  function setMuffle(amount) {
    if (!muffle) return;
    const f = 18000 * Math.pow(500 / 18000, Math.min(1, Math.max(0, amount)));
    muffle.frequency.setTargetAtTime(f, ctx.currentTime, .15);
  }
  function setDuck(amount) { if (duck) duck.gain.setTargetAtTime(1 - .75 * Math.min(1, Math.max(0, amount)), ctx.currentTime, .3); }

  const GESTURES = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  function firstGesture() {
    GESTURES.forEach(t => window.removeEventListener(t, firstGesture, true));
    if (!muted) unlock();
  }
  GESTURES.forEach(type => window.addEventListener(type, firstGesture, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (!muted) ctx.resume(); });

  window.PenthouseAudio = {
    unlock, setMuted, toggle: () => setMuted(!muted), isMuted: () => muted, onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    setMuffle, setDuck, whaleCall, siren, thunder, keyClick, whoosh, wipe
  };
}());
