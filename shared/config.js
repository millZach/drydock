// Every number that decides how the game feels. Client and server both read this file, so a change
// here changes prediction and authority together.

export const TICK = 60;
export const DT = 1 / TICK;

/** Button bits inside a command. */
export const BTN = { JUMP: 1, CROUCH: 2, SPRINT: 4, SCOPE: 8, ZOOM: 16, RELOAD: 32 };

export const MOVE = {
  radius: 0.34,
  height: 1.8,
  crouchHeight: 1.2,
  eye: 1.62,
  crouchEye: 1.05,
  slideEye: 0.85,

  walk: 5.0,
  sprint: 7.4,
  crouch: 2.6,
  scopedMul: 0.55,
  backMul: 0.9,

  // Halo-style: high and a little floaty, 1.46 m apex and 0.91 s in the air
  jump: 6.4,
  gravity: 14,
  groundAccel: 14,
  airAccel: 13,
  airSpeed: 5.6,
  coyote: 0.08,
  jumpBuffer: 0.1,
  step: 0.42,
  maxFall: 30,
};

/** Movement candidates. Each can be switched on and off while playing. */
export const MODS = {
  slide: { speed: 10, time: 0.75, cooldown: 0.45, friction: 5.2, label: 'Slide' },
  recoil: { kick: 7.2, maxUp: 10.5, label: 'Recoil jump' },
  grip: { time: 2.5, reach: 0.3, kickUp: 6.6, kickOut: 4.2, label: 'Mag grip' },
};
export const DEFAULT_MODS = { slide: true, recoil: true, grip: true };

export const GUN = {
  mag: 5,
  bolt: 1.0,            // s between shots
  boltOffScope: [0.1, 0.8], // working the bolt pulls you off the scope in this window
  reload: 2.4,
  scopeIn: 0.28,
  scopeOut: 0.18,
  trueAt: 0.85,         // scope progress from which the bullet goes exactly where you aim
  hipSpread: 1.1,       // degrees, standing still
  moveSpread: 1.4,      // added at full run
  airSpread: 1.2,       // added off the ground
  zoom: [1, 4, 8],
  range: 250,
  bodyDamage: 60,       // two body shots; a head shot always kills
  flinch: 0.25,         // s a hit keeps you out of the scope
};

export const LIFE = { hp: 100, regenDelay: 5, regenRate: 45, respawn: 2.5 };

export const MATCH = { kills: 10, minutes: 8, countdown: 3, rewindMs: 350, eyeTolerance: 0.5 };

export const HITBOX = { headUp: 0.05, headR: 0.155, bodyLow: 0.32, bodyTop: -0.26, bodyR: 0.31 };
