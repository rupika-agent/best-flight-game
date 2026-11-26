// Ridgeline Run — shared tuning numbers for the whole game.
// One place for every magic number so the flight model, the world and the
// renderer agree on units: metres, seconds, radians, knots and feet on the HUD.
export const CANVAS = { width: 1280, height: 720 };

export const VIEW = {
  focal: 760,
  farDistance: 1500,
  nearClip: 6,
  groundHalfWidth: 760,
  fogStart: 420,
  fogEnd: 1500,
};

export const PLANE = {
  cruiseSpeed: 55,
  maxSpeed: 88,
  minSpeed: 12,
  stallSpeed: 30,
  maxBank: 0.95,
  bankRate: 2.6,
  maxPitch: 0.42,
  pitchRate: 1.4,
  turnRate: 0.42,
  climbSink: 1.1,
  stallSink: 7.5,
  cameraBack: 15,
  cameraUp: 4.6,
  cameraAhead: 8,
};

export const COURSE = {
  startAltitude: 180,
  runwayZ: 5850,
  runwayLength: 420,
  runwayHalfWidth: 17,
  ringRadius: 30,
  ringPassScore: 100,
  landingScore: 400,
};

export const FUEL = {
  burnBase: 0.16,
  burnThrottle: 0.55,
  ringBonus: 6,
};

export const COLOURS = {
  day: {
    skyTop: '#2f6fb4',
    skyMid: '#7fb2dd',
    skyLow: '#cfe6f2',
    sun: '#fff3c4',
    ridgeFar: '#8fa8c8',
    ridgeNear: '#6d8a6d',
    meadowA: '#5d9b4a',
    meadowB: '#6fae57',
    meadowC: '#4c8a52',
    river: '#3f7fb8',
    rock: '#7d7468',
    snow: '#f4f8fb',
    pine: '#2e6b34',
    trunk: '#5a4030',
    ring: '#ff8c1a',
    ringPassed: '#37d67a',
    ringMissed: '#e5484d',
    runway: '#3c4148',
    runwayMark: '#f5f2e8',
    cloud: '#ffffff',
    fog: '#cfe6f2',
  },
  dusk: {
    skyTop: '#2c2a55',
    skyMid: '#7a4a6e',
    skyLow: '#e8956b',
    sun: '#ffd9a0',
    ridgeFar: '#6d5a80',
    ridgeNear: '#4c4458',
    meadowA: '#4a6b44',
    meadowB: '#55794c',
    meadowC: '#3f5c3e',
    river: '#4a6a9e',
    rock: '#6b5f58',
    snow: '#e8e2f0',
    pine: '#24492e',
    trunk: '#4a3428',
    ring: '#ffb02e',
    ringPassed: '#37d67a',
    ringMissed: '#e5484d',
    runway: '#33363d',
    runwayMark: '#f5f2e8',
    cloud: '#f2c9b8',
    fog: '#c98d7a',
  },
};

export const HUD = {
  panel: 'rgba(8, 18, 30, 0.72)',
  panelEdge: 'rgba(140, 220, 160, 0.55)',
  litGreen: '#8dff9e',
  litAmber: '#ffc857',
  litRed: '#ff5d5d',
  litCyan: '#8fd8ff',
  text: '#eaf6ff',
  dim: '#9fb8c8',
};

export const STEP = 1 / 60;
export const METRE_TO_FEET = 3.28084;
export const MS_TO_KNOTS = 1.94384;
