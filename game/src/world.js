// Ridgeline Run — the valley the game flies through.
// One seeded build produces the peaks, pines, river, clouds, target rings and
// the runway. The same seed always gives the same world, which is what makes
// the screenshot scenes reproducible. Terrain height is analytic (a sum of
// gaussian bumps), so the flight model, the trees and the renderer all agree
// on where the ground is.
import { makeRandom, range, clamp, smoothstep } from './random.js';
import { COURSE } from './config.js';

const WORLD_SEED = 20261126;

function buildPeaks(random, mission) {
  const peaks = [];
  const near = mission === 'canyon' ? 230 : 300;
  const count = mission === 'canyon' ? 46 : 40;
  for (let i = 0; i < count; i += 1) {
    const side = random() < 0.5 ? -1 : 1;
    const z = range(random, -200, COURSE.runwayZ + 900);
    // Keep the course mouth clear: no looming wall right where the flight starts.
    const minX = z < 1500 ? 340 : near;
    // And keep the runway approach clear so the strip is visible on final.
    const approachMinX = z > 5000 && z < 6500 ? 430 : minX;
    const x = side * range(random, Math.max(minX, approachMinX), 980);
    const height = range(random, 260, 780);
    const radius = range(random, 180, 320);
    peaks.push({ x, z, height, radius });
  }
  // A few giants far off to the sides so the horizon always has silhouettes.
  for (let i = 0; i < 8; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    peaks.push({
      x: side * range(random, 1000, 1500),
      z: range(random, 0, COURSE.runwayZ),
      height: range(random, 700, 1200),
      radius: range(random, 500, 800),
    });
  }
  return peaks;
}

function buildTrees(random, peaks) {
  const trees = [];
  for (let i = 0; i < 420; i += 1) {
    const z = range(random, -100, COURSE.runwayZ + 300);
    const side = random() < 0.5 ? -1 : 1;
    const x = side * range(random, 55, 520);
    if (Math.abs(x) < 26 && z > COURSE.runwayZ - 500) continue; // keep the runway clear
    const height = terrainHeightAt(peaks, x, z);
    if (height > 10) continue; // pines only grow on the valley floor
    trees.push({ x, z, size: range(random, 9, 20) });
  }
  trees.sort((a, b) => b.z - a.z);
  return trees;
}

function buildClouds(random) {
  const clouds = [];
  for (let i = 0; i < 16; i += 1) {
    clouds.push({
      x: range(random, -900, 900),
      y: range(random, 380, 560),
      z: range(random, 200, COURSE.runwayZ + 400),
      size: range(random, 60, 170),
    });
  }
  return clouds;
}

function buildRings(random, mission, peaks) {
  const spec = {
    rings: { count: 8, low: 130, high: 330, spread: 190 },
    canyon: { count: 10, low: 140, high: 260, spread: 150 },
    storm: { count: 8, low: 120, high: 300, spread: 210 },
  }[mission];
  const rings = [];
  const step = (COURSE.runwayZ - 900) / spec.count;
  for (let i = 0; i < spec.count; i += 1) {
    const x = range(random, -spec.spread, spec.spread);
    const z = 650 + i * step;
    // Never bury a ring inside a mountainside: lift it above the local ground.
    const ground = terrainHeightAt(peaks, x, z);
    const y = Math.max(range(random, spec.low, spec.high), ground + 70);
    rings.push({
      x,
      y,
      z,
      radius: COURSE.ringRadius,
      passed: false,
      missed: false,
    });
  }
  return rings;
}

// The valley floor stays flat along the course centreline so the flight is
// always possible: a peak's height fades to nothing within 90 m of x = 0
// and reaches full strength beyond 320 m. The renderer draws each peak at
// the height this function gives at the peak's own centre, so what you see
// is what you can hit.
export function terrainHeightAt(peaks, x, z) {
  const corridor = smoothstep(90, 320, Math.abs(x));
  let height = 0;
  for (let i = 0; i < peaks.length; i += 1) {
    const peak = peaks[i];
    const dx = x - peak.x;
    const dz = z - peak.z;
    const dist2 = dx * dx + dz * dz;
    const sigma = peak.radius * 0.55;
    if (dist2 > 9 * sigma * sigma) continue;
    height += peak.height * Math.exp(-dist2 / (2 * sigma * sigma));
  }
  return height * corridor;
}

export function riverXAt(z) {
  return 150 * Math.sin(z * 0.00042 + 0.6) + 60 * Math.sin(z * 0.0011 + 2.1) - 40;
}

export function buildWorld(mission) {
  const random = makeRandom(WORLD_SEED + mission.length * 977);
  const peaks = buildPeaks(random, mission);
  const trees = buildTrees(random, peaks);
  const clouds = buildClouds(random);
  const rings = buildRings(random, mission, peaks);
  return { mission, peaks, trees, clouds, rings, seed: WORLD_SEED };
}

export function groundHeight(world, x, z) {
  return terrainHeightAt(world.peaks, x, z);
}

export function clampToValley(x) {
  return clamp(x, -900, 900);
}
