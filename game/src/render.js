// Ridgeline Run — the renderer.
// A pseudo-3D chase view drawn on one 2D canvas: the camera sits behind the
// bush plane, the valley is projected with a pinhole camera, and every
// instrument on the HUD is drawn lit. Nothing here loads a file; all art is
// canvas paths, so the game runs from static files with no network request.
import { CANVAS, VIEW, PLANE, COURSE, HUD } from './config.js';
import { clamp, lerp, smoothstep } from './random.js';
import { groundHeight, riverXAt, terrainHeightAt } from './world.js';
import { PHASE, nextRing, distanceToRing, flightWarnings } from './flight.js';
import { METRE_TO_FEET, MS_TO_KNOTS } from './config.js';

const W = CANVAS.width;
const H = CANVAS.height;
const CX = W / 2;
const CY = H / 2;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColour(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  return `rgb(${r},${g},${bl})`;
}

function fogMix(palette, colour, distance) {
  const t = smoothstep(VIEW.fogStart, VIEW.fogEnd, distance);
  return mixColour(colour, palette.fog, t);
}

function makeCamera(flight) {
  const sin = Math.sin(flight.heading);
  const cos = Math.cos(flight.heading);
  return {
    x: flight.x - sin * PLANE.cameraBack,
    y: flight.y + PLANE.cameraUp,
    z: flight.z - cos * PLANE.cameraBack,
    yaw: flight.heading,
    pitch: flight.pitch,
  };
}

function project(camera, point) {
  const dx = point.x - camera.x;
  const dy = point.y - camera.y;
  const dz = point.z - camera.z;
  const sin = Math.sin(camera.yaw);
  const cos = Math.cos(camera.yaw);
  const rx = dx * cos - dz * sin;
  const rz = dx * sin + dz * cos;
  if (rz < VIEW.nearClip) return null;
  const scale = VIEW.focal / rz;
  const horizonY = CY + Math.tan(camera.pitch * 0.55) * VIEW.focal * 0.55;
  return {
    x: CX + rx * scale,
    y: horizonY - dy * scale,
    scale,
    depth: rz,
  };
}

function panelRect(ctx, x, y, w, h, radius = 8) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
}

function drawPanel(ctx, x, y, w, h) {
  panelRect(ctx, x, y, w, h);
  ctx.fillStyle = HUD.panel;
  ctx.fill();
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawSky(ctx, palette, camera, time) {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, palette.skyTop);
  gradient.addColorStop(0.55, palette.skyMid);
  gradient.addColorStop(0.78, palette.skyLow);
  gradient.addColorStop(1, palette.skyLow);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  // Sun with a soft halo, fixed in the sky ahead and to the left.
  const sunX = W * 0.2;
  const sunY = H * 0.16;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 120);
  halo.addColorStop(0, palette.sun);
  halo.addColorStop(0.25, 'rgba(255, 243, 196, 0.55)');
  halo.addColorStop(1, 'rgba(255, 243, 196, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
}

function drawRidge(ctx, palette, camera, ridgeZ, baseHeight, colour, wobble) {
  const horizonY = CY + Math.tan(camera.pitch * 0.55) * VIEW.focal * 0.55;
  ctx.beginPath();
  ctx.moveTo(-20, H);
  let first = true;
  for (let screenX = -20; screenX <= W + 20; screenX += 24) {
    const worldX = ((screenX - CX) / VIEW.focal) * ridgeZ + camera.x;
    const peak = baseHeight
      + 130 * Math.sin(worldX * 0.0016 + wobble)
      + 70 * Math.sin(worldX * 0.0042 + wobble * 2.3)
      + 34 * Math.sin(worldX * 0.011 + wobble * 0.7);
    const y = horizonY - peak * (VIEW.focal / ridgeZ);
    if (first) { ctx.lineTo(screenX, y); first = false; }
    else ctx.lineTo(screenX, y);
  }
  ctx.lineTo(W + 20, H);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

function drawClouds(ctx, palette, camera, world) {
  for (const cloud of world.clouds) {
    const p = project(camera, { x: cloud.x, y: cloud.y, z: cloud.z });
    if (!p || p.x < -220 || p.x > W + 220 || p.y < -80 || p.y > H * 0.7) continue;
    const s = cloud.size * p.scale * 0.9;
    ctx.fillStyle = mixColour(palette.cloud, palette.fog, smoothstep(500, 1400, p.depth) * 0.5);
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s, s * 0.36, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - s * 0.55, p.y + s * 0.08, s * 0.6, s * 0.26, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + s * 0.55, p.y + s * 0.06, s * 0.62, s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawGround(ctx, palette, camera) {
  const horizonY = CY + Math.tan(camera.pitch * 0.55) * VIEW.focal * 0.55;
  // Base fill: the far ground meets the horizon below eye level when the
  // camera is high, so paint the valley floor from the horizon down first —
  // otherwise a band of sky shows between the ridges and the farthest strip.
  ctx.fillStyle = fogMix(palette, palette.meadowA, VIEW.fogEnd);
  ctx.fillRect(0, Math.max(0, Math.floor(horizonY)), W, H);
  const bandStep = 90;
  const farZ = camera.z + VIEW.farDistance;
  const nearZ = camera.z - 60;
  const meadows = [palette.meadowA, palette.meadowB, palette.meadowC];
  let band = 0;
  for (let z = farZ; z > nearZ; z -= bandStep, band += 1) {
    const z0 = z - bandStep;
    const z1 = z;
    const a = project(camera, { x: -VIEW.groundHalfWidth, y: 0, z: z0 });
    const b = project(camera, { x: VIEW.groundHalfWidth, y: 0, z: z0 });
    const c = project(camera, { x: VIEW.groundHalfWidth, y: 0, z: z1 });
    const d = project(camera, { x: -VIEW.groundHalfWidth, y: 0, z: z1 });
    if (!a || !b || !c || !d) continue;
    const depth = (z - camera.z);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, meadows[band % 3], depth);
    ctx.fill();
  }
}

function drawRiver(ctx, palette, camera) {
  const step = 90;
  const farZ = camera.z + VIEW.farDistance;
  const nearZ = camera.z - 40;
  for (let z = farZ; z > nearZ; z -= step) {
    const z0 = z - step;
    const z1 = z;
    const x0 = riverXAt(z0);
    const x1 = riverXAt(z1);
    const a = project(camera, { x: x0 - 13, y: 0.6, z: z0 });
    const b = project(camera, { x: x0 + 13, y: 0.6, z: z0 });
    const c = project(camera, { x: x1 + 13, y: 0.6, z: z1 });
    const d = project(camera, { x: x1 - 13, y: 0.6, z: z1 });
    if (!a || !b || !c || !d) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, palette.river, z - camera.z);
    ctx.fill();
  }
}

function drawRunway(ctx, palette, camera, flight) {
  const z0 = COURSE.runwayZ;
  const z1 = COURSE.runwayZ + COURSE.runwayLength;
  const hw = COURSE.runwayHalfWidth;
  const corners = [
    project(camera, { x: -hw, y: 0.4, z: z0 }),
    project(camera, { x: hw, y: 0.4, z: z0 }),
    project(camera, { x: hw, y: 0.4, z: z1 }),
    project(camera, { x: -hw, y: 0.4, z: z1 }),
  ];
  if (corners.every(Boolean)) {
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, palette.runway, z0 - camera.z);
    ctx.fill();
    // Centreline dashes.
    ctx.fillStyle = fogMix(palette, palette.runwayMark, z0 - camera.z);
    for (let z = z0 + 30; z < z1 - 20; z += 60) {
      const p1 = project(camera, { x: -1.2, y: 0.7, z });
      const p2 = project(camera, { x: 1.2, y: 0.7, z });
      const p3 = project(camera, { x: 1.2, y: 0.7, z: z + 26 });
      const p4 = project(camera, { x: -1.2, y: 0.7, z: z + 26 });
      if (!p1 || !p2 || !p3 || !p4) continue;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fill();
    }
    // Threshold bars and the big 27.
    const label = project(camera, { x: 0, y: 1, z: z0 + 55 });
    if (label && label.depth < 1100) {
      ctx.fillStyle = fogMix(palette, palette.runwayMark, label.depth);
      ctx.font = `bold ${Math.max(10, Math.min(64, 150 * label.scale))}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('27', label.x, label.y);
    }
  }
  // Edge lights, only when close enough to read.
  if (z0 - camera.z < 1000) {
    ctx.fillStyle = palette.runwayMark;
    for (let z = z0; z <= z1; z += 60) {
      for (const side of [-hw, hw]) {
        const p = project(camera, { x: side, y: 1.2, z });
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.min(3.5, Math.max(1.5, 5 * p.scale)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // A red-roofed hangar beside the strip.
  const hut = [
    { x: 42, y: 0, z: z0 + 120 }, { x: 66, y: 0, z: z0 + 120 },
    { x: 66, y: 14, z: z0 + 120 }, { x: 54, y: 22, z: z0 + 120 },
    { x: 42, y: 14, z: z0 + 120 },
  ].map((p) => project(camera, p));
  if (hut.every(Boolean)) {
    ctx.beginPath();
    ctx.moveTo(hut[0].x, hut[0].y);
    for (let i = 1; i < hut.length; i += 1) ctx.lineTo(hut[i].x, hut[i].y);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, '#b8452f', z0 - camera.z);
    ctx.fill();
  }
}

function drawMountains(ctx, palette, camera, world) {
  const sorted = [...world.peaks].sort((a, b) => b.z - a.z);
  for (const peak of sorted) {
    const dz = peak.z - camera.z;
    if (dz < -peak.radius || dz > VIEW.farDistance + 400) continue;
    // Draw the peak at the height the flight model sees at its centre, so
    // the picture and the collision terrain never disagree.
    const apexHeight = terrainHeightAt(world.peaks, peak.x, peak.z);
    const apex = project(camera, { x: peak.x, y: apexHeight, z: peak.z });
    const left = project(camera, { x: peak.x - peak.radius, y: 0, z: peak.z });
    const right = project(camera, { x: peak.x + peak.radius, y: 0, z: peak.z });
    if (!apex || !left || !right) continue;
    if (apex.x < -300 || apex.x > W + 300) continue;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(apex.x, apex.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, palette.rock, Math.max(0, dz));
    ctx.fill();
    // Snow cap: the top fifth of the triangle.
    const capY = lerp(apex.y, left.y, 0.22);
    const capLeftX = lerp(apex.x, left.x, 0.22);
    const capRightX = lerp(apex.x, right.x, 0.22);
    ctx.beginPath();
    ctx.moveTo(capLeftX, capY);
    ctx.lineTo(apex.x, apex.y);
    ctx.lineTo(capRightX, capY);
    ctx.closePath();
    ctx.fillStyle = fogMix(palette, palette.snow, Math.max(0, dz));
    ctx.fill();
  }
}

function drawTrees(ctx, palette, camera, world) {
  for (const tree of world.trees) {
    const dz = tree.z - camera.z;
    if (dz < 8 || dz > 1050) continue;
    const base = project(camera, { x: tree.x, y: 0, z: tree.z });
    if (!base || base.x < -40 || base.x > W + 40) continue;
    const heightPx = tree.size * base.scale;
    if (heightPx < 2) continue;
    const colour = fogMix(palette, palette.pine, dz);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(base.x - heightPx * 0.32, base.y);
    ctx.lineTo(base.x, base.y - heightPx);
    ctx.lineTo(base.x + heightPx * 0.32, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(base.x - heightPx * 0.22, base.y - heightPx * 0.55);
    ctx.lineTo(base.x, base.y - heightPx * 1.25);
    ctx.lineTo(base.x + heightPx * 0.22, base.y - heightPx * 0.55);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRings(ctx, palette, camera, world, time) {
  const sorted = [...world.rings].sort((a, b) => b.z - a.z);
  world.rings.forEach((ring, index) => { ring.index = index; });
  for (const ring of sorted) {
    const dz = ring.z - camera.z;
    if (dz < 12 || dz > VIEW.farDistance) continue;
    const centre = project(camera, { x: ring.x, y: ring.y, z: ring.z });
    if (!centre) continue;
    const radiusPx = ring.radius * centre.scale;
    if (radiusPx < 3) continue;
    const isNext = world.rings.find((r) => !r.passed && !r.missed) === ring;
    let colour = palette.ring;
    if (ring.passed) colour = palette.ringPassed;
    if (ring.missed) colour = palette.ringMissed;
    ctx.save();
    if (isNext) {
      const pulse = 0.75 + 0.25 * Math.sin(time * 4);
      ctx.shadowColor = palette.ring;
      ctx.shadowBlur = 22 * pulse;
      ctx.lineWidth = Math.max(3, 9 * centre.scale * pulse);
    } else {
      ctx.lineWidth = Math.max(2, 6 * centre.scale);
    }
    ctx.strokeStyle = fogMix(palette, colour, Math.max(0, dz));
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radiusPx, radiusPx * 0.94, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (isNext && radiusPx > 14) {
      ctx.fillStyle = HUD.litAmber;
      ctx.font = `bold ${Math.max(12, Math.min(22, 26 * centre.scale + 10))}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`RING ${ring.index + 1}`, centre.x, centre.y - radiusPx - 8);
    }
  }
}

function drawPlaneShadow(ctx, camera, flight, world) {
  const ground = groundHeight(world, flight.x, flight.z);
  if (flight.y - ground > 320) return;
  const p = project(camera, { x: flight.x, y: ground + 1, z: flight.z + 6 });
  if (!p) return;
  const size = clamp(60 * p.scale, 4, 90);
  ctx.fillStyle = 'rgba(10, 20, 10, 0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlane(ctx, camera, flight, time) {
  const nose = project(camera, {
    x: flight.x + Math.sin(flight.heading) * PLANE.cameraAhead,
    y: flight.y + 0.5,
    z: flight.z + Math.cos(flight.heading) * PLANE.cameraAhead,
  });
  const sx = nose ? nose.x : CX;
  const sy = nose ? nose.y + 128 : CY + 60;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(flight.bank * 0.85);
  const s = 1.05;
  ctx.scale(s, s);
  // Wings.
  ctx.fillStyle = '#e8542f';
  ctx.beginPath();
  ctx.moveTo(-14, 6);
  ctx.lineTo(-102, 26);
  ctx.lineTo(-98, 40);
  ctx.lineTo(-10, 22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 6);
  ctx.lineTo(102, 26);
  ctx.lineTo(98, 40);
  ctx.lineTo(10, 22);
  ctx.closePath();
  ctx.fill();
  // Tail.
  ctx.fillStyle = '#c7431f';
  ctx.beginPath();
  ctx.moveTo(-8, 30);
  ctx.lineTo(-46, 52);
  ctx.lineTo(-42, 60);
  ctx.lineTo(-4, 44);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, 30);
  ctx.lineTo(46, 52);
  ctx.lineTo(42, 60);
  ctx.lineTo(4, 44);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 28);
  ctx.lineTo(-10, 62);
  ctx.lineTo(10, 62);
  ctx.closePath();
  ctx.fillStyle = '#e8542f';
  ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(-14, 0, 14, 0);
  body.addColorStop(0, '#f7f3ea');
  body.addColorStop(0.5, '#ffffff');
  body.addColorStop(1, '#d8d2c2');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.quadraticCurveTo(13, -30, 12, 6);
  ctx.quadraticCurveTo(11, 34, 4, 52);
  ctx.lineTo(-4, 52);
  ctx.quadraticCurveTo(-11, 34, -12, 6);
  ctx.quadraticCurveTo(-13, -30, 0, -58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 60, 60, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Orange cheatline.
  ctx.strokeStyle = '#e8542f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-11, 8);
  ctx.quadraticCurveTo(0, 14, 11, 8);
  ctx.stroke();
  // Cockpit windows.
  ctx.fillStyle = '#16324a';
  ctx.beginPath();
  ctx.moveTo(-8, -38);
  ctx.quadraticCurveTo(0, -44, 8, -38);
  ctx.lineTo(7, -20);
  ctx.quadraticCurveTo(0, -16, -7, -20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(160, 220, 255, 0.5)';
  ctx.beginPath();
  ctx.moveTo(-5, -36);
  ctx.lineTo(0, -39);
  ctx.lineTo(4, -30);
  ctx.lineTo(-2, -28);
  ctx.closePath();
  ctx.fill();
  // Registration.
  ctx.fillStyle = '#33414f';
  ctx.font = 'bold 9px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N27RR', 0, 34);
  // Propeller: a translucent disc and two blades spinning with time.
  ctx.fillStyle = 'rgba(200, 210, 220, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, -58, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -58);
  ctx.rotate(time * 22);
  ctx.fillStyle = 'rgba(40, 40, 40, 0.75)';
  ctx.fillRect(-2, -22, 4, 44);
  ctx.rotate(Math.PI / 2);
  ctx.fillRect(-2, -22, 4, 44);
  ctx.restore();
  ctx.fillStyle = '#2c2c2c';
  ctx.beginPath();
  ctx.arc(0, -58, 4, 0, Math.PI * 2);
  ctx.fill();
  // Navigation lights.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(-102, 33, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#30e05a';
  ctx.beginPath();
  ctx.arc(102, 33, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function drawCompass(ctx, flight) {
  const width = 460;
  const x0 = CX - width / 2;
  const y = 12;
  drawPanel(ctx, x0 - 10, y, width + 20, 40);
  const headingDeg = ((flight.heading * 180) / Math.PI % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  panelRect(ctx, x0, y, width, 40);
  ctx.clip();
  ctx.font = 'bold 12px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let offset = -180; offset <= 180; offset += 15) {
    const deg = Math.round(((headingDeg + offset) % 360 + 360) % 360);
    const px = CX + (offset / 180) * (width / 2) * 1.5;
    if (px < x0 - 14 || px > x0 + width + 14) continue;
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg];
    const showLabel = cardinal || deg % 30 === 0;
    if (showLabel) {
      ctx.fillStyle = cardinal ? HUD.litAmber : HUD.dim;
      ctx.fillText(cardinal ?? String(deg), px, y + 13);
    }
    ctx.fillStyle = HUD.panelEdge;
    ctx.fillRect(px - 0.5, y + 26, 1, cardinal ? 12 : 7);
  }
  ctx.restore();
  ctx.fillStyle = HUD.litGreen;
  ctx.beginPath();
  ctx.moveTo(CX - 6, y);
  ctx.lineTo(CX + 6, y);
  ctx.lineTo(CX, y + 9);
  ctx.closePath();
  ctx.fill();
  // Heading readout in its own little box below the strip, clear of the ticks.
  drawPanel(ctx, CX - 42, y + 48, 84, 26);
  ctx.fillStyle = HUD.text;
  ctx.font = 'bold 15px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, CX, y + 61);
}

function drawReadout(ctx, x, y, label, value, colour) {
  ctx.fillStyle = HUD.dim;
  ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, x, y);
  ctx.fillStyle = colour;
  ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
  ctx.fillText(value, x, y + 28);
}

function drawHud(ctx, flight, world, time) {
  // Top-left instrument block.
  drawPanel(ctx, 16, 12, 250, 118);
  drawReadout(ctx, 30, 36, 'ALTITUDE  FT', String(Math.round(flight.y * METRE_TO_FEET)), HUD.litGreen);
  drawReadout(ctx, 150, 36, 'AIRSPEED  KT', String(Math.round(flight.speed * MS_TO_KNOTS)), HUD.litGreen);
  drawReadout(ctx, 30, 100, 'VERT SPEED  FPM', String(Math.round(flight.verticalSpeed * METRE_TO_FEET * 60)), flight.verticalSpeed < -6 ? HUD.litRed : HUD.litCyan);
  drawReadout(ctx, 150, 100, 'THROTTLE', `${Math.round(flight.throttle * 100)}%`, HUD.litAmber);

  drawCompass(ctx, flight);

  // Top-right mission block.
  drawPanel(ctx, W - 266, 12, 250, 118);
  ctx.fillStyle = HUD.dim;
  ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(flight.mission.name.toUpperCase(), W - 252, 36);
  ctx.fillStyle = HUD.text;
  ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
  ctx.fillText(`RINGS ${flight.ringsPassed}/${flight.ringsTotal}`, W - 252, 64);
  ctx.fillStyle = HUD.litAmber;
  ctx.fillText(`SCORE ${flight.score}`, W - 252, 94);
  ctx.fillStyle = HUD.dim;
  ctx.font = 'bold 13px ui-monospace, Menlo, monospace';
  ctx.fillText(`TIME ${formatTime(flight.time)}`, W - 252, 116);

  // Bottom-left: throttle and fuel bars.
  drawPanel(ctx, 16, H - 132, 150, 116);
  barGauge(ctx, 40, H - 112, 18, 76, flight.throttle, HUD.litGreen, 'THR');
  barGauge(ctx, 84, H - 112, 18, 76, flight.fuel / 100, flight.fuel < 20 ? HUD.litRed : HUD.litAmber, 'FUEL');
  ctx.fillStyle = flight.fuel < 20 ? HUD.litRed : HUD.text;
  ctx.font = 'bold 12px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(flight.fuel)}%`, 112, H - 40);

  // Bottom-right: artificial horizon.
  drawArtificialHorizon(ctx, flight);

  // Centre: next ring / runway distance, under the compass so the aircraft
  // sprite never covers it.
  const target = distanceToRing(flight, world);
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px ui-monospace, Menlo, monospace';
  if (target) {
    ctx.fillStyle = HUD.litAmber;
    ctx.fillText(`NEXT RING ${target.metres} m`, CX, 100);
  } else {
    const runwayMetres = Math.max(0, Math.round(COURSE.runwayZ - flight.z));
    ctx.fillStyle = HUD.litGreen;
    ctx.fillText(`RUNWAY 27 — ${runwayMetres} m AHEAD`, CX, 100);
  }

  // Message banner and warnings, below the target readout.
  if (flight.messageTimer > 0 && flight.message) {
    ctx.fillStyle = HUD.litAmber;
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.fillText(flight.message, CX, 132);
  }
  const warnings = flightWarnings(flight, world);
  if (warnings.length > 0 && Math.floor(time * 2.5) % 2 === 0) {
    ctx.fillStyle = HUD.litRed;
    ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
    ctx.fillText(warnings.join('  •  '), CX, 162);
  }

  // Speed streaks at the edges when fast.
  if (flight.speed > 66 && flight.phase === PHASE.FLYING) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i += 1) {
      const yy = ((time * 900 + i * 173) % 720);
      const len = 40 + flight.speed;
      ctx.beginPath();
      ctx.moveTo(8, yy);
      ctx.lineTo(8 + len, yy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W - 8, (yy + 97) % 720);
      ctx.lineTo(W - 8 - len, (yy + 97) % 720);
      ctx.stroke();
    }
  }

  if (flight.time < 12 && flight.phase === PHASE.FLYING) {
    ctx.fillStyle = 'rgba(234, 246, 255, 0.75)';
    ctx.font = '13px ui-monospace, Menlo, monospace';
    ctx.fillText('W/S throttle   •   Arrow keys pitch & bank   •   Mouse steers   •   P pause   •   R restart', CX, H - 16);
  }
}

function barGauge(ctx, x, y, w, h, fraction, colour, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, h);
  const fillH = Math.round(h * clamp(fraction, 0, 1));
  ctx.fillStyle = colour;
  ctx.fillRect(x, y + h - fillH, w, fillH);
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = HUD.dim;
  ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h + 14);
}

function drawArtificialHorizon(ctx, flight) {
  const cx = W - 92;
  const cy = H - 76;
  const radius = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(flight.bank);
  const pitchPx = clamp(flight.pitch * 90, -radius, radius);
  ctx.fillStyle = '#4a90c8';
  ctx.fillRect(-radius, -radius - pitchPx, radius * 2, radius + pitchPx);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-radius, -pitchPx, radius * 2, radius + pitchPx);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-radius, -pitchPx);
  ctx.lineTo(radius, -pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = HUD.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Fixed wings marker.
  ctx.strokeStyle = HUD.litAmber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.moveTo(cx + 10, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.stroke();
  ctx.fillStyle = HUD.litAmber;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = HUD.dim;
  ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + radius + 14);
}

function drawTitle(ctx, missions, selected, best) {
  ctx.fillStyle = 'rgba(6, 14, 26, 0.45)';
  ctx.fillRect(0, 0, W, H);
  const gradient = ctx.createLinearGradient(0, H * 0.42, 0, H);
  gradient.addColorStop(0, 'rgba(6, 14, 26, 0)');
  gradient.addColorStop(1, 'rgba(6, 14, 26, 0.88)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD.litAmber;
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.fillText('A L P I N E   A I R M A I L', CX, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 84px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('RIDGELINE RUN', CX, 200);
  ctx.fillStyle = HUD.text;
  ctx.font = '20px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('Fly the bush plane through the rings, then put her down on Runway 27.', CX, 238);

  const cardW = 300;
  const gap = 24;
  const totalW = cardW * 3 + gap * 2;
  let x = CX - totalW / 2;
  missions.forEach((mission, index) => {
    const y = 300;
    const h = 150;
    const isSelected = index === selected;
    drawPanel(ctx, x, y, cardW, h);
    if (isSelected) {
      ctx.strokeStyle = HUD.litAmber;
      ctx.lineWidth = 3;
      panelRect(ctx, x, y, cardW, h);
      ctx.stroke();
    }
    ctx.fillStyle = isSelected ? HUD.litAmber : HUD.dim;
    ctx.font = 'bold 13px ui-monospace, Menlo, monospace';
    ctx.fillText(`${index + 1} — ${mission.difficulty.toUpperCase()}`, CX - totalW / 2 + cardW / 2 + index * (cardW + gap), y + 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(mission.name, x + cardW / 2, y + 66);
    ctx.fillStyle = HUD.text;
    ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
    wrapText(ctx, mission.tagline, x + cardW / 2, y + 96, cardW - 32, 20);
    x += cardW + gap;
  });

  ctx.fillStyle = HUD.text;
  ctx.font = '17px ui-monospace, Menlo, monospace';
  ctx.fillText('ENTER or click to fly  •  1 / 2 / 3 choose a sortie  •  W/S throttle, arrows pitch & bank, mouse steers', CX, 500);
  ctx.fillStyle = HUD.dim;
  ctx.font = '15px ui-monospace, Menlo, monospace';
  ctx.fillText('Rings pay 100 points and 6 fuel. Land on the strip for 400 plus a time bonus.', CX, 528);
  if (best > 0) {
    ctx.fillStyle = HUD.litAmber;
    ctx.font = 'bold 16px ui-monospace, Menlo, monospace';
    ctx.fillText(`BEST SCORE THIS SESSION: ${best}`, CX, 566);
  }
  ctx.fillStyle = 'rgba(234, 246, 255, 0.6)';
  ctx.font = '13px ui-monospace, Menlo, monospace';
  ctx.fillText('An original game — no network, no libraries, just canvas and a seeded valley.', CX, H - 24);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  const lines = [''];
  for (const word of words) {
    const trial = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = trial;
  }
  lines.forEach((line, i) => ctx.fillText(line, cx, y + i * lineHeight));
}

function drawEndPanel(ctx, title, lines, accent) {
  drawPanel(ctx, CX - 320, H / 2 - 150, 640, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 44px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(title, CX, H / 2 - 88);
  ctx.fillStyle = HUD.text;
  ctx.font = '19px ui-sans-serif, system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, CX, H / 2 - 30 + i * 34);
  });
  ctx.fillStyle = HUD.dim;
  ctx.font = '16px ui-monospace, Menlo, monospace';
  ctx.fillText('R fly again  •  1 / 2 / 3 change sortie', CX, H / 2 + 118);
}

// The one entry point: draw a whole frame for the current screen.
export function render(ctx, view) {
  const { flight, world, palette, screen, time, missions, selectedMission, best } = view;
  const camera = makeCamera(flight);
  drawSky(ctx, palette, camera, time);
  drawRidge(ctx, palette, camera, camera.z + 1450, 260, palette.ridgeFar, 1.7);
  drawRidge(ctx, palette, camera, camera.z + 1050, 150, palette.ridgeNear, 4.2);
  drawClouds(ctx, palette, camera, world);
  drawGround(ctx, palette, camera);
  drawRiver(ctx, palette, camera);
  drawRunway(ctx, palette, camera, flight);
  drawMountains(ctx, palette, camera, world);
  drawTrees(ctx, palette, camera, world);
  drawRings(ctx, palette, camera, world, time);
  drawPlaneShadow(ctx, camera, flight, world);
  drawPlane(ctx, camera, flight, time);

  if (screen === PHASE.TITLE) {
    drawTitle(ctx, missions, selectedMission, best);
    return;
  }
  drawHud(ctx, flight, world, time);
  if (screen === PHASE.PAUSED) {
    ctx.fillStyle = 'rgba(6, 14, 26, 0.55)';
    ctx.fillRect(0, 0, W, H);
    drawEndPanel(ctx, 'PAUSED', ['Take a breath. The valley will wait.'], HUD.litCyan);
  } else if (screen === PHASE.CRASHED) {
    drawEndPanel(ctx, 'CRASHED', [
      flight.crashReason,
      `Rings ${flight.ringsPassed}/${flight.ringsTotal}   •   Score ${flight.score}`,
      `Time ${formatTime(flight.time)}`,
    ], HUD.litRed);
  } else if (screen === PHASE.LANDED) {
    drawEndPanel(ctx, 'MISSION COMPLETE', [
      `${flight.mission.name} — all rings flown, wheels on Runway 27.`,
      `Rings ${flight.ringsPassed}/${flight.ringsTotal}   •   Landing +${flight.landedBonus}   •   Time bonus +${flight.timeBonus}`,
      `Final score ${flight.score}`,
    ], HUD.litGreen);
  }
}
