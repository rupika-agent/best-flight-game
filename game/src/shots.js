// Ridgeline Run — the screenshot scenes behind ?shot=start|play|rings|landing.
// Each scene plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (bank toward the next ring,
// pitch toward its height, throttle to hold cruise speed), so the frame is
// what a short game really looks like — and the same seed always gives the
// same frame. The game freezes on the staged frame when ?shot= is present.
import { STEP, COURSE } from './config.js';
import { PHASE, stepFlight } from './flight.js';
import { windAt } from './missions.js';
import { clamp } from './random.js';

const SCENES = {
  start: { mission: 0, seconds: 0, screen: PHASE.TITLE },
  play: { mission: 0, seconds: 19, screen: PHASE.FLYING },
  rings: { mission: 1, seconds: 34, screen: PHASE.FLYING },
  landing: { mission: 1, seconds: 0, screen: PHASE.FLYING, toRunway: true },
};

export function autopilot(flight, world) {
  const rings = world.rings;
  // Aim at the first ring still ahead of the nose. A ring already crossed
  // (passed or missed) is never chased backwards — the pilot moves on. The
  // switch happens at the crossing itself, never early: turning away 100 m
  // out is how the last ring gets missed.
  const next = rings.find((ring) => !ring.passed && !ring.missed && ring.z - flight.z > 0)
    ?? rings.find((ring) => !ring.passed && !ring.missed);
  let targetX = 0;
  let targetY = 45;
  let targetZ = COURSE.runwayZ + 100;
  const gliding = !next;
  if (next) {
    targetX = next.x;
    targetY = next.y;
    targetZ = next.z;
  } else {
    // No rings left: ride a glide slope down to the threshold. The target
    // is allowed to run below the ground past the threshold, so the plane
    // keeps descending firmly instead of floating 17 m above the slope on
    // proportional error alone; the landing check catches it at 2.5 m.
    targetX = 0;
    targetY = clamp((COURSE.runwayZ + 60 - flight.z) * 0.08, -15, 60);
    targetZ = COURSE.runwayZ + 100;
  }
  const dz = Math.max(60, targetZ - flight.z);
  const wantHeading = Math.atan2(targetX - flight.x, dz);
  let headingError = wantHeading - flight.heading;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;
  const bank = clamp(headingError * 1.6, -1, 1);
  // PD on altitude: the vertical-speed term stops the dive/climb from
  // overshooting the ring's height as the error closes. On the glide the
  // damping is light, so the descent itself is not fought.
  const altitudeError = targetY - flight.y;
  const damping = gliding ? 0.5 : 2.0;
  const dampedError = altitudeError - flight.verticalSpeed * damping;
  const pitch = clamp(dampedError / 120, -1, 1) * 0.9;
  const throttle = flight.speed < 50 ? 1 : flight.speed > 60 ? -1 : 0;
  return { bank, pitch, throttle };
}

// Stage one scene: reset the flight, run it forward, and return the screen
// to draw over it. `toRunway` flies the whole canyon course, rings and all,
// then lines up a final approach so the runway fills the frame.
export function stageShot(name, flight, world, mission) {
  const scene = SCENES[name] ?? SCENES.start;
  const selectedMission = scene.mission;
  flight.phase = PHASE.FLYING;
  flight.x = 0;
  flight.y = 180;
  flight.z = 0;
  flight.heading = 0;
  flight.pitch = 0;
  flight.bank = 0;
  flight.speed = 46;
  flight.throttle = 0.66;
  flight.fuel = mission.fuel;
  flight.time = 0;
  flight.score = 0;
  flight.ringsPassed = 0;
  flight.message = '';
  flight.messageTimer = 0;

  if (scene.screen === PHASE.TITLE) {
    // Title scene: the plane holds over the valley mouth, rings ahead,
    // title overlay drawn on top by the renderer.
    flight.phase = PHASE.TITLE;
    flight.y = 150;
    flight.z = 0;
    flight.speed = 46;
    flight.throttle = 0.6;
    return { screen: PHASE.TITLE, missionIndex: selectedMission };
  }

  const totalSteps = scene.toRunway ? 60 * 240 : Math.round(scene.seconds / STEP);
  let previousRings = 0;
  for (let step = 0; step < totalSteps; step += 1) {
    if (flight.phase !== PHASE.FLYING) break;
    const controls = autopilot(flight, world);
    const gust = windAt(mission, flight.time, world.seed);
    stepFlight(flight, world, controls, gust, STEP);
    if (flight.ringsPassed > previousRings) previousRings = flight.ringsPassed;
    if (scene.toRunway && flight.z > 5400) break;
  }
  if (scene.toRunway) {
    // Final approach: low, slow, lined up on the centreline, descending
    // gently so the strip fills the frame ahead.
    flight.x = 0;
    flight.y = 30;
    flight.z = 5600;
    flight.heading = 0;
    flight.pitch = -0.06;
    flight.bank = 0;
    flight.speed = 46;
    flight.throttle = 0.5;
    flight.verticalSpeed = flight.speed * Math.sin(flight.pitch) - 1;
  }
  flight.message = '';
  flight.messageTimer = 0;
  return { screen: PHASE.FLYING, missionIndex: selectedMission };
}

export function sceneMission(name) {
  return (SCENES[name] ?? SCENES.start).mission;
}

export function shotNames() {
  return Object.keys(SCENES);
}
