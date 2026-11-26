// Ridgeline Run — the flight model and the rules of a sortie.
// Arcade physics with real trade-offs: throttle buys speed but burns fuel,
// banking turns the plane but bleeds lift, and slow flight sinks. The model
// runs on a fixed step so a scripted autopilot reproduces the same flight.
import { PLANE, COURSE, FUEL, STEP } from './config.js';
import { clamp, lerp } from './random.js';
import { groundHeight } from './world.js';

export const PHASE = {
  TITLE: 'title',
  FLYING: 'flying',
  PAUSED: 'paused',
  COMPLETE: 'complete',
  CRASHED: 'crashed',
  LANDED: 'landed',
};

export function freshFlight(mission, world) {
  return {
    mission,
    phase: PHASE.TITLE,
    x: 0,
    y: COURSE.startAltitude,
    z: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    bank: 0,
    speed: 42,
    throttle: 0.62,
    fuel: mission.fuel,
    damage: 0,
    score: 0,
    ringsPassed: 0,
    ringsTotal: world.rings.length,
    time: 0,
    verticalSpeed: 0,
    windX: 0,
    message: '',
    messageTimer: 0,
    crashReason: '',
    landedBonus: 0,
    timeBonus: 0,
    best: 0,
  };
}

function ringState(flight, world) {
  const next = world.rings.find((ring) => !ring.passed && !ring.missed);
  return next ?? null;
}

export function nextRing(flight, world) {
  return ringState(flight, world);
}

function checkRingCrossing(flight, world, previousZ) {
  const ring = ringState(flight, world);
  if (!ring || previousZ >= ring.z || flight.z < ring.z) return;
  const dx = flight.x - ring.x;
  const dy = flight.y - ring.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (distance <= ring.radius) {
    ring.passed = true;
    flight.ringsPassed += 1;
    flight.score += COURSE.ringPassScore;
    flight.fuel = Math.min(100, flight.fuel + FUEL.ringBonus);
    flight.message = `RING ${flight.ringsPassed}/${flight.ringsTotal}  +100`;
    flight.messageTimer = 1.6;
  } else {
    ring.missed = true;
    flight.message = 'RING MISSED';
    flight.messageTimer = 1.6;
  }
}

function checkLanding(flight, world) {
  const onStrip = Math.abs(flight.x) <= COURSE.runwayHalfWidth;
  const nearStrip = flight.z >= COURSE.runwayZ - 40 && flight.z <= COURSE.runwayZ + COURSE.runwayLength;
  if (!nearStrip) return false;
  if (flight.y <= 2.5) {
    const hard = flight.verticalSpeed < -9;
    const fast = flight.speed > 64;
    const tilted = Math.abs(flight.bank) > 0.38;
    if (!onStrip) return crash(flight, 'Landed off the runway');
    if (hard) return crash(flight, 'Hard landing — came down too fast');
    if (fast) return crash(flight, 'Overspeed landing — too fast to stop');
    if (tilted) return crash(flight, 'Wingtip strike — landed banked');
    flight.phase = PHASE.LANDED;
    flight.landedBonus = COURSE.landingScore;
    flight.timeBonus = Math.max(0, Math.round((flight.mission.par - flight.time) * 2));
    flight.score += flight.landedBonus + flight.timeBonus;
    return true;
  }
  return false;
}

function crash(flight, reason) {
  flight.phase = PHASE.CRASHED;
  flight.crashReason = reason;
  flight.damage = 100;
  return true;
}

// One fixed step of flight. `controls` is { throttle, bank, pitch } in -1..1
// (bank/pitch are stick deflections), `gust` is the lateral wind push.
export function stepFlight(flight, world, controls, gust, dt = STEP) {
  if (flight.phase !== PHASE.FLYING) return;
  flight.time += dt;

  const previousZ = flight.z;
  flight.throttle = clamp(flight.throttle + controls.throttle * dt * 0.9, 0, 1);
  const targetBank = controls.bank * PLANE.maxBank;
  flight.bank += clamp(targetBank - flight.bank, -PLANE.bankRate * dt, PLANE.bankRate * dt);
  const targetPitch = controls.pitch * PLANE.maxPitch;
  flight.pitch += clamp(targetPitch - flight.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  flight.roll = flight.bank;

  // Speed chases the throttle, and climbing trades speed for height.
  const targetSpeed = PLANE.minSpeed + flight.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
  flight.speed += (targetSpeed - flight.speed) * 0.55 * dt;
  flight.speed -= Math.sin(flight.pitch) * 14 * dt;
  flight.speed = clamp(flight.speed, 6, PLANE.maxSpeed + 6);

  // Banking turns the plane; the turn tightens with speed and bank.
  // Bank right (positive) turns right: heading grows and x grows with it.
  flight.heading += flight.bank * PLANE.turnRate * (flight.speed / PLANE.cruiseSpeed) * dt;

  const stalled = flight.speed < PLANE.stallSpeed;
  const climb = flight.speed * Math.sin(flight.pitch);
  const sink = stalled ? PLANE.stallSink : PLANE.climbSink;
  flight.verticalSpeed = climb - sink * (1 - flight.throttle * 0.25);
  flight.y += flight.verticalSpeed * dt;

  flight.x += Math.sin(flight.heading) * flight.speed * dt + gust * dt;
  flight.z += Math.cos(flight.heading) * flight.speed * dt;
  flight.x = clamp(flight.x, -950, 950);

  flight.fuel -= (FUEL.burnBase + FUEL.burnThrottle * flight.throttle) * dt;
  if (flight.fuel <= 0) {
    flight.fuel = 0;
    flight.throttle = Math.max(0, flight.throttle - dt * 0.5);
  }

  if (flight.messageTimer > 0) flight.messageTimer -= dt;

  checkRingCrossing(flight, world, previousZ);

  const ground = groundHeight(world, flight.x, flight.z);
  if (flight.y <= ground + 2.5) {
    // Touchdown height and the landing check share the same 2.5 m line, so
    // a gentle arrival on the strip always counts as a landing, never a
    // float past the threshold.
    if (flight.z >= COURSE.runwayZ - 40 && flight.z <= COURSE.runwayZ + COURSE.runwayLength + 60) {
      checkLanding(flight, world);
      if (flight.phase === PHASE.FLYING) crash(flight, 'Hit the ground short of the runway');
    } else {
      crash(flight, ground > 40 ? 'Flew into the mountainside' : 'Hit the valley floor');
    }
    return;
  }

  if (flight.z > COURSE.runwayZ + COURSE.runwayLength + 500) {
    crash(flight, 'Overshot the valley — out of airspace');
    return;
  }

  const allRingsDone = world.rings.every((ring) => ring.passed || ring.missed);
  if (allRingsDone && flight.z > COURSE.runwayZ - 1200 && flight.messageTimer <= 0) {
    flight.message = 'ALL RINGS DONE — LAND ON RUNWAY 27';
    flight.messageTimer = 2.5;
  }

  if (stalled && flight.messageTimer <= 0) {
    flight.message = 'STALL — NOSE DOWN, ADD POWER';
    flight.messageTimer = 1.2;
  }
  if (flight.fuel < 20 && flight.fuel > 0 && flight.messageTimer <= 0) {
    flight.message = 'LOW FUEL';
    flight.messageTimer = 1.2;
  }
  if (flight.y - ground < 35 && flight.messageTimer <= 0) {
    flight.message = 'PULL UP — TERRAIN';
    flight.messageTimer = 1.0;
  }
}

export function flightWarnings(flight, world) {
  const warnings = [];
  if (flight.phase !== PHASE.FLYING) return warnings;
  if (flight.speed < PLANE.stallSpeed) warnings.push('STALL');
  if (flight.fuel < 20) warnings.push('LOW FUEL');
  const ground = groundHeight(world, flight.x, flight.z);
  if (flight.y - ground < 35) warnings.push('TERRAIN');
  return warnings;
}

export function distanceToRing(flight, world) {
  const ring = ringState(flight, world);
  if (!ring) return null;
  const dx = ring.x - flight.x;
  const dy = ring.y - flight.y;
  const dz = ring.z - flight.z;
  return { metres: Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz)), ring };
}

export function missionComplete(flight) {
  return flight.phase === PHASE.LANDED;
}

export function lerpFlight(a, b, t) {
  return lerp(a, b, t);
}
