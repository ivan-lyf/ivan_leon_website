/* Which version of the room a visitor walks into, by their own clock.
 * One room and one city, lit three ways: morning (low sun and haze), noon
 * (clear sky) and night (rain). ?time=morning|noon|night picks one directly.
 */
(function () {
  'use strict';
  const NAMES = ['morning', 'noon', 'night'];
  function at(hour) { return hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'noon' : 'night'; }
  function now() {
    const asked = new URLSearchParams(location.search).get('time');
    return NAMES.includes(asked) ? asked : at(new Date().getHours());
  }
  window.PenthouseTime = { NAMES, at, now };
}());
