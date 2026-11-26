// Ridgeline Run — the game loop and the screens that hold it together.
// A fixed-step loop (60 Hz) drives the flight model; the renderer draws the
// frame. ?shot=<name>&seed=<n> stages a screenshot scene and freezes it, so
// a headless browser captures exactly the frame the autopilot reached.
import { CANVAS, STEP, COLOURS } from './config.js';
import { buildWorld } from './world.js';
import { freshFlight, stepFlight, PHASE } from './flight.js';
import { MISSIONS, missionByIndex, windAt } from './missions.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, sceneMission } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CANVAS.width;
canvas.height = CANVAS.height;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : 7;

const input = createInput(canvas);
const audio = createAudio();

let selectedMission = 0;
let best = 0;
let world = buildWorld(MISSIONS[selectedMission].id);
let flight = freshFlight(MISSIONS[selectedMission], world);
let screen = PHASE.TITLE;
let frozen = false;
let time = 0;
let lastRings = 0;
let lastPhase = PHASE.TITLE;

function selectMission(index) {
  selectedMission = ((index % MISSIONS.length) + MISSIONS.length) % MISSIONS.length;
  world = buildWorld(MISSIONS[selectedMission].id);
  flight = freshFlight(MISSIONS[selectedMission], world);
  flight.best = best;
  screen = PHASE.TITLE;
  lastRings = 0;
  lastPhase = PHASE.TITLE;
}

function startFlying() {
  world = buildWorld(MISSIONS[selectedMission].id);
  flight = freshFlight(MISSIONS[selectedMission], world);
  flight.best = best;
  flight.phase = PHASE.FLYING;
  screen = PHASE.FLYING;
  lastRings = 0;
  lastPhase = PHASE.FLYING;
  audio.unlock();
}

function drawFrame() {
  const palette = COLOURS[MISSIONS[selectedMission].palette];
  render(ctx, {
    flight,
    world,
    palette,
    screen,
    time,
    missions: MISSIONS,
    selectedMission,
    best,
  });
}

function handleScreens() {
  if (input.consume('mission1')) selectMission(0);
  if (input.consume('mission2')) selectMission(1);
  if (input.consume('mission3')) selectMission(2);
  if (input.consume('mute')) audio.toggleMute();
  if (screen === PHASE.TITLE) {
    if (input.consume('start') || input.consumeClick()) startFlying();
    return;
  }
  if (screen === PHASE.FLYING) {
    if (input.consume('pause')) {
      screen = PHASE.PAUSED;
      flight.phase = PHASE.PAUSED;
    }
    if (input.consume('restart')) startFlying();
    return;
  }
  if (screen === PHASE.PAUSED) {
    if (input.consume('pause') || input.consume('start')) {
      screen = PHASE.FLYING;
      flight.phase = PHASE.FLYING;
    }
    if (input.consume('restart')) startFlying();
    return;
  }
  if (screen === PHASE.CRASHED || screen === PHASE.LANDED) {
    if (input.consume('restart') || input.consume('start') || input.consumeClick()) startFlying();
  }
}

function frame() {
  if (frozen) return;
  handleScreens();
  if (screen === PHASE.FLYING && flight.phase === PHASE.FLYING) {
    const controls = input.controls();
    const gust = windAt(MISSIONS[selectedMission], flight.time, world.seed);
    stepFlight(flight, world, controls, gust, STEP);
    if (flight.ringsPassed > lastRings) {
      audio.ring();
      lastRings = flight.ringsPassed;
    }
    if (flight.phase === PHASE.CRASHED && lastPhase === PHASE.FLYING) audio.crash();
    if (flight.phase === PHASE.LANDED && lastPhase === PHASE.FLYING) {
      audio.land();
      best = Math.max(best, flight.score);
    }
    if (flight.phase === PHASE.CRASHED) {
      screen = PHASE.CRASHED;
      best = Math.max(best, flight.score);
    }
    if (flight.phase === PHASE.LANDED) screen = PHASE.LANDED;
    lastPhase = flight.phase;
    audio.update(flight.throttle, flight.speed, true);
  } else {
    audio.update(0, 0, false);
  }
  time += STEP;
  drawFrame();
  requestAnimationFrame(frame);
}

if (shotName) {
  // Screenshot mode: pick the scene's mission, build its world, stage the
  // flight once, draw it once, and stop. The frame a headless browser
  // captures is exactly the staged frame.
  const missionIndex = sceneMission(shotName);
  selectedMission = missionIndex;
  world = buildWorld(MISSIONS[selectedMission].id);
  flight = freshFlight(MISSIONS[selectedMission], world);
  const staged = stageShot(shotName, flight, world, MISSIONS[selectedMission]);
  screen = staged.screen;
  frozen = true;
  time = flight.time + 0.4;
  drawFrame();
  document.title = `Ridgeline Run — shot ${shotName}`;
} else {
  drawFrame();
  requestAnimationFrame(frame);
}
