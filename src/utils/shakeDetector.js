// Tells a deliberate shake from everything else a phone goes through in a hand. A shake is several
// strong jolts, each the opposite way from the one before, in quick succession. Tilting the phone,
// turning it over, setting it down or knocking it gives one or two at most.
const STRONG = 1.1; // g, on top of gravity
const JOLTS = 4; // two full back-and-forths
const WITHIN = 1200; // ms, from the first jolt to the last
const REST = 1500; // ms after a shake before another one counts
const GRAVITY_LAG = 400; // ms: how slowly the idea of which way is down follows the readings

export const READING_EVERY = 40; // ms: often enough to see both ends of a fast shake

// Give it each accelerometer reading (in g) and its time in ms; true once per shake.
export function shakeDetector() {
    let gravity = null, last = 0, quietUntil = 0;
    let jolts = []; // { at, dir }
    return ({ x, y, z }, now) => {
        if (!gravity || now - last > 1000) { gravity = [x, y, z]; last = now; jolts = []; return false; }
        const dt = Math.max(0, now - last);
        last = now;
        const k = dt / (GRAVITY_LAG + dt);
        gravity = [x, y, z].map((v, i) => gravity[i] + (v - gravity[i]) * k);
        const move = [x, y, z].map((v, i) => v - gravity[i]);
        if (now < quietUntil || Math.hypot(...move) < STRONG) return false;
        jolts = jolts.filter((j) => now - j.at <= WITHIN);
        const before = jolts[jolts.length - 1];
        // More of the same push isn't another jolt.
        if (before && move.reduce((sum, v, i) => sum + v * before.dir[i], 0) >= 0) return false;
        jolts.push({ at: now, dir: move });
        if (jolts.length < JOLTS) return false;
        jolts = [];
        quietUntil = now + REST;
        return true;
    };
}
