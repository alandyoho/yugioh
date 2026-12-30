import { test as run } from 'node:test';
import assert from 'node:assert/strict';

// The app's files aren't next to the server's on the Pi: these tests are skipped there.
const missing = (e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; };
const { shakeDetector, READING_EVERY } = await import('../../src/utils/shakeDetector.js').catch(missing);
const test = (name, body) => run(name, { skip: !shakeDetector }, body);

// How many shakes are seen in `seconds` of readings; motion(t) gives [x, y, z] in g, gravity included.
function shakes(motion, seconds, every = READING_EVERY) {
  const isShake = shakeDetector();
  let n = 0;
  for (let ms = 0; ms <= seconds * 1000; ms += every) { const [x, y, z] = motion(ms / 1000); if (isShake({ x, y, z }, 1e6 + ms)) n++; }
  return n;
}
const G = 9.81;
// Held upright, moved side to side `cm` each way, `hz` times a second, from 0.5s to `until`.
const wave = (hz, cm, until = 9) => (t) => {
  const w = 2 * Math.PI * hz;
  return [t > 0.5 && t < until ? (w * w * cm / 100 / G) * Math.sin(w * (t - 0.5)) : 0, -0.8, -0.6];
};
const spin = (seconds, turn) => (t) => {
  const a = Math.min(1, Math.max(0, (t - 0.5) / seconds)) * turn;
  return [0, -Math.cos(a), -Math.sin(a)];
};

test('a deliberate shake counts, whatever its speed', () => {
  for (const [hz, cm] of [[3, 6], [4, 5], [5, 4], [6, 3]]) assert.equal(shakes(wave(hz, cm, 1.6), 3), 1, `${hz} a second, ${cm} cm`);
});

test('one shake is one undo, not several', () => {
  assert.equal(shakes(wave(4, 6, 1.9), 4), 1);
});

test('tilting the phone or turning it over does not count', () => {
  for (const seconds of [0.15, 0.3, 0.6, 1]) for (const turn of [Math.PI / 2, Math.PI]) assert.equal(shakes(spin(seconds, turn), 3), 0, `${turn} in ${seconds}s`);
  // Turned over and straight back.
  assert.equal(shakes((t) => { const a = t > 0.5 && t < 1.1 ? Math.PI * Math.sin(((t - 0.5) / 0.6) * Math.PI) : 0; return [0, -Math.cos(a), -Math.sin(a)]; }, 3), 0);
});

test('setting it down, a knock, walking and small wobbles do not count', () => {
  const knock = (t) => [0, 0, -1 + (t > 0.5 && t < 0.8 ? 4 * Math.exp(-(t - 0.5) * 18) * Math.cos((t - 0.5) * 60) : 0)];
  assert.equal(shakes(knock, 3), 0);
  const walk = (t) => [0.2 * Math.sin(2 * Math.PI * t), -0.8 - 0.5 * Math.sin(2 * Math.PI * 2 * t), -0.6];
  assert.equal(shakes(walk, 10), 0);
  assert.equal(shakes(wave(2, 5), 6), 0);
  assert.equal(shakes(wave(8, 0.3), 6), 0);
});
