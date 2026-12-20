// Every number that decides how the game feels. Client and server both read this file, so a change
// here changes prediction and authority together.

export const TICK = 60;
export const DT = 1 / TICK;

/** Button bits inside a command. */
export const BTN = { JUMP: 1, CROUCH: 2, SPRINT: 4, SCOPE: 8, ZOOM: 16, RELOAD: 32, RIFLE: 64, PISTOL: 128 };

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

/** Sprint, then crouch: a burst that bleeds off, and a low profile while it lasts. */
export const SLIDE = { speed: 10, time: 0.75, cooldown: 0.45, friction: 5.2 };

/** A shot fired in the air throws you the other way. It costs a round. */
export const RECOIL_JUMP = { kick: 7.2, maxUp: 10.5 };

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
  draw: 0.5,            // s to put the pistol away and have the rifle up
};

/** The pistol everyone carries, for up close: three body shots, two if one is a head shot, one on somebody the rifle has hit. */
export const PISTOL = {
  mag: 10,
  gap: 0.15,            // s between shots, one per pull of the trigger
  reload: 1.5,
  draw: 0.35,           // s to have it up after the rifle
  scopeIn: 0.13,        // over its sights
  scopeOut: 0.12,
  aimedMul: 0.85,       // walking speed over the sights
  zoom: 1.25,
  hipSpread: 1.3,       // degrees, as for the rifle
  moveSpread: 1.2,
  airSpread: 1.4,
  bodyDamage: 40,
  headDamage: 80,
  near: 15,             // m up to which it does all of that
  far: 40,              // m from which it does only the share `least`
  least: 0.35,
};

export const LIFE = { hp: 100, regenDelay: 5, regenRate: 45, respawn: 2.5 };

export const MATCH = { kills: 10, minutes: 8, countdown: 3, rewindMs: 350, eyeTolerance: 0.5 };

/** A round against the bots: about five minutes. */
export const PRACTICE = { kills: 20 };

/** After the last kill everyone plays on for `hold` seconds while the body falls. Then it is shown again, from `lead` seconds before the shot. */
export const FINALE = { hold: 1.2, lead: 3.5 };

export const HITBOX = { headUp: 0.05, headR: 0.155, bodyLow: 0.32, bodyTop: -0.26, bodyR: 0.31 };
