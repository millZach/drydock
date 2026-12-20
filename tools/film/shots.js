// The film, shot by shot. Places in metres, yaw 0 looks along -z (uphill in Hill Town), pi/2 along -x.
// secs: how long on screen. on: the moment of the fight (its own clock) that comes `at` seconds into the shot. speed: [seconds from that moment, how fast].
// you / cast: at, path [x, z], look [{ to, t, secs }], and when each button is held or pressed. cam: filmed from outside instead of through your eyes.
const W = Math.PI / 2, SEA = Math.PI;
const JUMP = (to) => [{ to: 'go' }, { t: 0.42, secs: 0.28, to: { yaw: 0, pitch: -1.3 } }, { t: 0.82, secs: 0.6, to, dir: 1 }];      // look down, shoot the ground, turn round in the air
const SNAP = (yaw, pitch) => [{ to: { yaw, pitch } }, { t: 0.55, secs: 0.33, to: 'm', over: 0.05 }], QUICK = [[-0.1, 1], [0, 0.38]];
const PREY = { at: [10.6, 6, 7.4], yaw: 0.2, path: [[7.6, 8.6]], start: 1.0, sprint: false }, RIVAL = { name: 'Cinder', kills: 9, at: [1.1, 19.5, -13.6], yaw: SEA, scope: [[0, 9]] };
/** The name at the end, s seconds after it begins to show. */
function TITLE(s) {
  const e = document.getElementById('title') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'title', innerHTML: '<b>Bolt</b><span>1v1 sniper duels in your browser</span>' })), k = (a, b) => { const u = Math.max(0, Math.min(1, (s - a) / (b - a))); return u * u * (3 - 2 * u); };
  e.style.opacity = k(0, 0.35); e.firstChild.style.transform = `translateY(${(1 - k(0, 0.5)) * 2.5}vh)`; e.lastChild.style.opacity = k(0.3, 0.7);
}
export const SHOTS = [
  { name: 'sun', map: 'hilltown', secs: 2.25, on: 1.38, at: 0.5, speed: [[-0.14, 1], [-0.02, 0.28], [0.2, 0.28], [0.42, 1]],
    you: { at: [0.8, 12, -13.6], yaw: SEA, look: [{ to: 'runner' }, { t: 1.75, secs: 0.7, to: { yaw: SEA - 0.28, pitch: -0.16 } }], path: [[-0.6, -4]], start: 1.85, scope: [[0, 1.5]], fire: [1.38] },
    cast: { runner: { at: [-15.5, 6, 4.5], yaw: -W, path: [[-12.4, 7], [-7.4, 9.2], [-2, 9.6]] } } },
  { name: 'slide', map: 'dock', fov: 98, secs: 3, on: 1.95, at: 1.25, speed: [[-0.2, 1], [-0.03, 0.4], [0.1, 0.4], [0.26, 1], [1.12, 1], [1.22, 0.6]],
    you: { at: [27, 0, 6.2], yaw: W, path: [[8, 6.3]], look: [{ to: 'go' }, { t: 1.5, secs: 0.35, to: 'a', over: 0.04 }, { t: 2.25, secs: 0.55, to: 'b', over: 0.04 }], crouch: [[1.25, 2.1]], scope: [[1.55, 9]], fire: [1.95, 3.2] },
    cast: { a: { at: [-10.5, 0, 12], yaw: 0, path: [[-9.5, 2]], start: 1.12 }, b: { at: [-12.8, 5.18, 8.4], yaw: 0, path: [[-17.4, 7.4]], start: 2.45, sprint: false } } },
  { name: 'blast', map: 'hilltown', secs: 0.75, on: 0.75, at: 0.45, speed: [[0, 1], [0.1, 0.8]],
    you: { at: [3.5, 12, -8.2], yaw: 0, path: [[3.5, -12.5]], look: JUMP('prey'), jump: [0.62], fire: [0.75] },
    cast: { prey: PREY } },
  { name: 'fling', map: 'hilltown', secs: 1.25, on: 0.75, at: 0.25, speed: [[0, 0.7], [0.25, 0.62]],
    cast: { jumper: { at: [3.5, 12, -8.2], yaw: 0, path: [[3.5, -12.5]], look: JUMP([9, 7.6, 8]), jump: [0.62], fire: [0.75], scope: [[1.5, 9]] } },
    cam: ({ pose, u }) => { const q = pose('jumper'); return { at: [9.4, 12.7 + u * 0.7, -6.6], to: [q.x + 0.3, 13.1 + (q.y - 12) * 0.8, q.z], fov: 62 }; } },
  { name: 'airshot', map: 'hilltown', secs: 1.75, on: 1.84, at: 0.75, speed: [[-0.3, 0.9], [-0.04, 0.35], [0.14, 0.35], [0.3, 1]],
    you: { at: [3.5, 12, -8.2], yaw: 0, path: [[3.5, -12.5]], look: JUMP('prey'), jump: [0.62], fire: [0.75, 1.84], scope: [[1.5, 9]] },
    cast: { prey: PREY } },
  { name: 'market', map: 'hilltown', secs: 0.75, on: 1.0, at: 0.5, speed: QUICK,
    you: { at: [-3.6, 6, 3.6], yaw: W, look: SNAP(W + 0.25, 0), scope: [[0.6, 9]], fire: [1.0] }, cast: { m: { at: [-14.5, 9, -4], yaw: SEA, path: [[-14.5, 6]], start: 0.05 } } },
  { name: 'bridge', map: 'dock', secs: 0.75, on: 1.0, at: 0.5, speed: QUICK,
    you: { at: [-0.9, 10, 10], yaw: W, look: SNAP(W + 0.2, -0.1), scope: [[0.6, 9]], fire: [1.0] }, cast: { m: { at: [-24, 4.5, 19.5], yaw: W, path: [[-8, 18.6]], start: 0 } } },
  { name: 'boathouse', map: 'hilltown', secs: 0.75, on: 1.0, at: 0.5, speed: QUICK,
    you: { at: [18.6, 0, 18.5], yaw: W, look: SNAP(W - 0.2, 0), scope: [[0.6, 9]], fire: [1.0] }, cast: { m: { at: [3.5, 0, 24], yaw: 0, path: [[3.2, 14]], start: 0.1 } } },
  { name: 'noscope', map: 'dock', rifle: 'b', secs: 0.75, on: 1.0, at: 0.4, speed: [[0, 0.8], [0.1, 0.6]],
    you: { at: [1.4, 0, 5.6], yaw: W, path: [[-0.4, 5.9]], start: 0.2, sprint: false, look: [{ to: { yaw: W - 0.3, pitch: -0.03 } }, { t: 0.62, secs: 0.3, to: 'm', over: 0.05 }], fire: [1.0] }, cast: { m: { at: [-4.9, 0, 8.4], yaw: 0, path: [[-4.4, 2]], start: 0.35 } } },
  { name: 'stair', map: 'hilltown', secs: 1.75, on: 1, at: 0.25, speed: [[0, 1]],
    cast: { c: { at: [0.6, 12, -14.5], yaw: SEA, path: [[0.6, 9]], crouch: [[1.95, 2.7]] } },
    cam: ({ pose, u }) => { const q = pose('c'); return { at: [q.x + 1.6 - u * 2.6, q.y + 0.75, q.z + 3.6], to: [q.x, q.y + 1.15, q.z], fov: 64 }; } },
  { name: 'final', map: 'hilltown', secs: 2.5, score: true, on: 2.2, at: 2.0, speed: [[-0.16, 1], [-0.02, 0.2], [0.35, 0.2]],
    you: { at: [2.4, 0, 23.4], yaw: 0, kills: 9, path: [[4.4, 22.8]], start: 0.5, sprint: false, look: [{ to: { yaw: 0.1, pitch: 0.2 } }, { t: 1.15, secs: 0.45, to: 'rival', over: 0.04 }], scope: [[1.25, 9]], zoom: [1.5], fire: [2.2] },
    cast: { rival: { ...RIVAL, look: [{ to: [3.2, 2.1, 17.6] }], fire: [0.85] } } },
  { name: 'fall', map: 'hilltown', secs: 3.75, on: 1.5, at: 0.22, speed: [[0, 0.5], [0.08, 0.3], [0.5, 0.42], [0.9, 1]],
    cast: { rival: { ...RIVAL, look: [{ to: 'me' }] }, me: { at: [4.4, 0, 22.8], yaw: 0, look: [{ to: 'rival' }], scope: [[0.5, 9]], fire: [1.5], shake: 0 } },
    cam: ({ u, ease, mix }) => { const k = ease(u * 1.25) * 0.9 + u * 0.1; return { at: [mix(1.75, 1.2, k), mix(20.75, 21.75, k), mix(-16.5, -14.9, k)], to: [mix(0.75, -3.4, k), mix(21.0, 22.15, k), mix(-13.2, -5, k)], fov: 68, hand: 0.7 }; },
    page: (s) => TITLE(s - 1.5) },
];
