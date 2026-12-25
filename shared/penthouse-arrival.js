/* Loading: the room out of focus. A tiny blurred still for the time of day shows
 * at once, then the live room sharpens out of it as soon as its first frame is
 * ready (the look is all in penthouse.css). Nothing moves while it loads; real progress still reaches screen
 * readers, and no timer simulates it. The overlay stops taking input as the fade
 * starts, so the reveal never delays the visitor. */
(function () {
  'use strict';
  if (window.ROOM_MODE !== 'penthouse') return;
  const overlay = document.getElementById('loading');
  const panel = document.getElementById('arrival');
  if (!overlay || !panel) return;
  const status = document.getElementById('arrival-status');
  const meter = document.getElementById('arrival-progress');
  const FADE_MS = 450;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const weights = { city: 22, room: 58, traffic: 15, view: 5 };
  const tasks = { city: 0, room: 0, traffic: 0, view: 0 };
  let value = 0, failed = false, finished = false, disposed = false, hideTimer, exitTimer;
  document.documentElement.classList.add('room-loading');
  if (window.PenthouseTime) document.documentElement.dataset.time = window.PenthouseTime.now();

  function render() {
    value = Math.round(Object.keys(weights).reduce((sum, key) => sum + weights[key] * tasks[key], 0));
    // 100 means the first rendered frame is ready, not merely that downloads finished.
    if (!finished) value = Math.min(value, 99);
    meter.setAttribute('aria-valuenow', String(value));
  }
  function progress(task, fraction) {
    if (disposed || failed || finished || !Object.prototype.hasOwnProperty.call(weights, task) || !Number.isFinite(fraction)) return;
    tasks[task] = Math.max(tasks[task], Math.min(1, Math.max(0, fraction)));
    render();
  }
  // Preserve the scene's stage hook while keeping the loading copy quiet.
  function stage() {}
  function finish() {
    if (disposed || failed || finished) return;
    finished = true;
    Object.keys(tasks).forEach(key => tasks[key] = 1);
    render(); status.textContent = 'Ready'; panel.dataset.state = 'ready';
    // Reveal immediately once the first frame is ready; no minimum display time.
    exitTimer = setTimeout(() => {
      overlay.classList.add('arrival-leaving');
      // The sentence fades in with the room rather than after it.
      document.documentElement.classList.remove('room-loading');
      hideTimer = setTimeout(() => {
        overlay.style.display = 'none'; overlay.setAttribute('aria-hidden', 'true');
      }, reduced.matches ? 0 : FADE_MS);
    }, 0);
  }
  function fail(message) {
    if (disposed) return;
    clearTimeout(exitTimer); clearTimeout(hideTimer);
    failed = true; panel.dataset.state = 'error';
    overlay.classList.remove('arrival-leaving'); overlay.style.display = 'flex';
    overlay.style.opacity = '1'; overlay.removeAttribute('aria-hidden');
    document.documentElement.classList.add('room-loading');
    status.textContent = message;
  }
  function dispose() { disposed = true; clearTimeout(exitTimer); clearTimeout(hideTimer); }
  window.PenthouseArrival = { progress, stage, finish, fail, dispose };
  render();
}());
