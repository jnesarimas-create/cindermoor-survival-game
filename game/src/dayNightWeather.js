// CINDERMOOR — the day, the night and the weather. A full day is 72 seconds
// of play; dawn 0.00–0.16, day 0.16–0.50, dusk 0.50–0.66, night 0.66–1.00.
// The pace toggle (key T) runs the clock at 2×. On a storm day the rain
// arrives promptly in the day or dusk phase and passes within seconds, so a
// rainy daylight is a matter of minutes, not luck. The campfire burns down
// unless it is fed.
import {
  DAY_SECONDS, PHASE, CAMPFIRE_FUEL_SECONDS, STORM_CHANCE_PER_DAY,
  RAIN_START_PER_STEP, RAIN_STOP_PER_STEP,
} from './config.js';

export const EVENT_NONE = 0;
export const EVENT_DUSK = 4;
export const EVENT_NIGHT = 8;
export const EVENT_DAY = 16;

export function phaseOf(time) {
  if (time < PHASE.DAWN_END) return 0;
  if (time < PHASE.DAY_END) return 1;
  if (time < PHASE.DUSK_END) return 2;
  return 3;
}

export function phaseNameOf(time) {
  return ['DAWN', 'DAY', 'DUSK', 'NIGHT'][phaseOf(time)];
}

// Advance the clock, the weather and the campfire by one fixed step.
// `state` is the world state; `addToast` announces phase changes.
export function stepDayNight(state, dt, random, addToast) {
  let out = EVENT_NONE;
  const prevPhase = phaseOf(state.time);
  state.time += (dt * state.pace) / DAY_SECONDS;
  if (state.time >= 1) {
    state.time -= 1;
    state.day += 1;
    state.stormToday = random.chance(STORM_CHANCE_PER_DAY);
  }
  const nowPhase = phaseOf(state.time);
  if (nowPhase !== prevPhase) {
    if (nowPhase === 2) { out |= EVENT_DUSK; addToast('Dusk falls — return to the fire.'); }
    if (nowPhase === 3) { out |= EVENT_NIGHT; addToast('Night on the moor. Stay in the light.'); }
    if (nowPhase === 0) { out |= EVENT_DAY; addToast(`Day ${state.day} dawns over Cindermoor.`); }
  }
  const wantRain = state.stormToday && (nowPhase === 1 || nowPhase === 2) && random.next() < RAIN_START_PER_STEP;
  if (wantRain && !state.raining) { state.raining = true; addToast('Rain sweeps in off the moor.'); }
  if (state.raining) {
    state.rainAmount = Math.min(1, state.rainAmount + dt * 0.4);
    if (random.next() < RAIN_STOP_PER_STEP) { state.raining = false; }
  } else {
    state.rainAmount = Math.max(0, state.rainAmount - dt * 0.3);
  }
  if (state.campfire.lit) {
    state.campfire.fuel -= dt;
    if (state.campfire.fuel <= 0) {
      state.campfire.lit = false;
      addToast('The campfire has gone out — feed it timber!');
    }
  }
  return out;
}
