// Ridgeline Run — the three sorties.
// Same valley, three ways to fly it: a gentle ring run, a low canyon mail
// delivery, and a gusty dusk ridge crossing. Each mission is one line of
// tuning on top of the same world builder.
export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    tagline: 'Thread all 8 rings, then land on Runway 27.',
    fuel: 100,
    wind: 0,
    par: 150,
    palette: 'day',
    difficulty: 'Easy',
  },
  {
    id: 'canyon',
    name: 'Canyon Mail',
    tagline: 'Low mail run: 10 rings down in the canyon, tight fuel.',
    fuel: 85,
    wind: 0.4,
    par: 170,
    palette: 'day',
    difficulty: 'Medium',
  },
  {
    id: 'storm',
    name: 'Storm Ridge',
    tagline: 'Dusk crossing in gusting wind. 8 rings, 80 fuel, no excuses.',
    fuel: 80,
    wind: 1,
    par: 160,
    palette: 'dusk',
    difficulty: 'Hard',
  },
];

export function missionByIndex(index) {
  return MISSIONS[((index % MISSIONS.length) + MISSIONS.length) % MISSIONS.length];
}

export function missionById(id) {
  return MISSIONS.find((mission) => mission.id === id) ?? MISSIONS[0];
}

// Lateral wind push (m/s) at a moment in the flight: a slow swell plus
// seeded gusts. Zero for the calm missions.
export function windAt(mission, time, seed) {
  if (mission.wind === 0) return 0;
  const swell = Math.sin(time * 0.55 + seed * 0.01) * 5.5;
  const gust = Math.sin(time * 1.7 + seed * 0.13) * Math.sin(time * 0.23) * 4.5;
  return (swell + gust) * mission.wind;
}
