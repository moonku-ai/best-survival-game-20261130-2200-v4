'use strict';
/* Tidebound Isles — the world: three isles in one sea, plus the cave under Ore Isle.
   Deterministic from a seed so a screenshot can be reproduced with ?seed=N. */

const ISLANDS = [
  { id: 'home',  name: 'Home Isle', cx: 800,  cy: 720,  rx: 640, ry: 480, kind: 'forest' },
  { id: 'ore',   name: 'Ore Isle',  cx: 2720, cy: 620,  rx: 560, ry: 420, kind: 'rocky' },
  { id: 'green', name: 'Green Isle', cx: 1750, cy: 1880, rx: 660, ry: 430, kind: 'meadow' },
];
const DOCKS = {
  home:  { x: 800,  y: 1180 },
  ore:   { x: 2720, y: 1020 },
  green: { x: 1750, y: 1470 },
};
const CAVE = { w: 1400, h: 900, mouth: { x: 2900, y: 500 } };

function islandFactor(ix, x, y) {
  const isl = ISLANDS[ix];
  const dx = (x - isl.cx) / isl.rx, dy = (y - isl.cy) / isl.ry;
  return dx * dx + dy * dy;
}
function islandAt(x, y) {
  for (let i = 0; i < ISLANDS.length; i++) if (islandFactor(i, x, y) <= 1) return i;
  return -1;
}
function isLand(x, y) { return islandAt(x, y) >= 0; }
function terrainAt(x, y) {
  const ix = islandAt(x, y);
  if (ix < 0) return 'sea';
  const f = islandFactor(ix, x, y);
  if (f > 0.78) return 'sand';
  return ISLANDS[ix].kind === 'rocky' ? 'rock' : 'grass';
}

function makeWorld(seed) {
  const rnd = mulberry32(seed);
  const world = {
    seed, time: 8, day: 1, score: 0, kills: 0, questsDone: 0,
    nodes: [], animals: [], wolves: [], bats: [], sharks: [],
    structures: [], traps: [], rafts: [], particles: [],
    floats: [], // damage numbers
    mara: null, shipBuilt: false,
    caveOre: [], caveBats: [],
    stats: { gathered: 0, crafted: 0, cooked: 0, smelted: 0, sailed: 0 },
  };
  // --- resource nodes, scattered per island with a minimum gap ---
  function scatter(isleIx, type, count, minGap) {
    const isl = ISLANDS[isleIx];
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 40) {
      tries++;
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.86;
      const x = isl.cx + Math.cos(a) * isl.rx * r;
      const y = isl.cy + Math.sin(a) * isl.ry * r;
      if (terrainAt(x, y) === 'sand') continue;
      let ok = true;
      for (const n of world.nodes) {
        if (n.type === type && dist2(n.x, n.y, x, y) < minGap * minGap) { ok = false; break; }
      }
      if (!ok) continue;
      world.nodes.push({ type, x, y, hp: nodeHp(type), maxHp: nodeHp(type), seed: rnd() * 1000, respawn: 0 });
      placed++;
    }
  }
  function nodeHp(t) { return t === 'tree' ? 3 : t === 'rock' ? 3 : t === 'bush' ? 2 : t === 'resin' ? 2 : t === 'vinebush' ? 2 : 4; }
  scatter(0, 'tree', 26, 70); scatter(0, 'rock', 12, 80); scatter(0, 'bush', 14, 70);
  scatter(0, 'resin', 7, 90); scatter(0, 'vinebush', 8, 80);
  scatter(1, 'rock', 16, 70); scatter(1, 'tree', 8, 80); scatter(1, 'resin', 4, 90);
  scatter(2, 'tree', 18, 70); scatter(2, 'bush', 16, 60); scatter(2, 'vinebush', 10, 70);
  scatter(2, 'resin', 6, 90); scatter(2, 'rock', 8, 80);
  // ore veins on Ore Isle surface (a teaser) and inside the cave (the real supply)
  scatter(1, 'ore', 3, 120);
  for (let i = 0; i < 9; i++) {
    world.caveOre.push({
      x: 150 + rnd() * (CAVE.w - 300), y: 150 + rnd() * (CAVE.h - 300),
      hp: 4, maxHp: 4, seed: rnd() * 1000,
    });
  }
  // Sun Crystal, deep in the cave (quest 3 target)
  world.caveOre.push({ x: CAVE.w - 140, y: CAVE.h - 130, hp: 1, maxHp: 1, crystal: true, seed: 7 });
  // rabbits on Green Isle (and a few on Home)
  for (let i = 0; i < 7; i++) world.animals.push(makeRabbit(2, rnd));
  for (let i = 0; i < 3; i++) world.animals.push(makeRabbit(0, rnd));
  // sharks patrol the open sea
  for (let i = 0; i < 3; i++) {
    world.sharks.push({
      kind: 'shark', x: 1400 + rnd() * 1200, y: 1100 + rnd() * 500,
      hp: CONFIG.sharkHp, maxHp: CONFIG.sharkHp, angle: rnd() * Math.PI * 2,
      state: 'patrol', target: null, biteCd: 0, flash: 0, wanderT: 0,
    });
  }
  // Mara waits on Green Isle, stranded
  world.mara = {
    kind: 'mara', x: 1750, y: 1750, hp: 100, state: 'stranded',
    followX: 0, followY: 0, atkCd: 0, gatherT: 18, talkCd: 0,
  };
  // the starting campfire is already lit on Home Isle
  world.structures.push({ type: 'campfire', x: 800, y: 800, lit: true });
  return world;
}

function makeRabbit(isleIx, rnd) {
  const isl = ISLANDS[isleIx];
  const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.7;
  return {
    kind: 'rabbit', x: isl.cx + Math.cos(a) * isl.rx * r, y: isl.cy + Math.sin(a) * isl.ry * r,
    hp: CONFIG.rabbitHp, maxHp: CONFIG.rabbitHp, angle: rnd() * Math.PI * 2,
    state: 'graze', wanderT: rnd() * 3, flash: 0, hopT: 0,
  };
}

function phaseOf(time) {
  const t = time / CONFIG.dayLength;
  if (t < CONFIG.dayFrac) return 'day';
  if (t < CONFIG.dayFrac + CONFIG.duskFrac) return 'dusk';
  return 'night';
}
function phaseName(time) {
  const t = time / CONFIG.dayLength;
  if (t < 0.12) return 'Dawn';
  if (t < CONFIG.dayFrac) return 'Day';
  if (t < CONFIG.dayFrac + CONFIG.duskFrac) return 'Dusk';
  if (t < 0.88) return 'Night';
  return 'Late night';
}
function daylight(time) {
  // 1 = full day light, 0 = deep night
  const ph = phaseOf(time);
  if (ph === 'day') return 1;
  if (ph === 'dusk') {
    const f = (time / CONFIG.dayLength - CONFIG.dayFrac) / CONFIG.duskFrac;
    return 1 - f * 0.75;
  }
  return 0.22;
}

/* ---------- rendering ---------- */

function drawWorld(ctx, cam, world, player, now) {
  const W = CONFIG.worldW, H = CONFIG.worldH;
  const dl = daylight(world.time);
  // sea
  const seaGrad = ctx.createLinearGradient(0, cam.y - 400, 0, cam.y + 900);
  seaGrad.addColorStop(0, '#0e6b74');
  seaGrad.addColorStop(0.5, '#0f5e66');
  seaGrad.addColorStop(1, '#0a4a55');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(cam.x - 40, cam.y - 40, cam.w + 80, cam.h + 80);
  // animated wave strokes
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const wx = ((hash2(i, 3, 11) * W + now * 12 * (0.5 + hash2(i, 5, 2))) % W);
    const wy = hash2(i, 7, 5) * H;
    if (wx < cam.x - 80 || wx > cam.x + cam.w + 80 || wy < cam.y - 40 || wy > cam.y + cam.h + 40) continue;
    ctx.beginPath();
    ctx.moveTo(wx - 26, wy);
    ctx.quadraticCurveTo(wx, wy - 7 + Math.sin(now * 1.4 + i) * 3, wx + 26, wy);
    ctx.stroke();
  }
  // islands
  for (let i = 0; i < ISLANDS.length; i++) drawIsland(ctx, ISLANDS[i], cam, world, now);
  // docks
  for (const k of Object.keys(DOCKS)) {
    const d = DOCKS[k];
    if (d.x < cam.x - 60 || d.x > cam.x + cam.w + 60 || d.y < cam.y - 60 || d.y > cam.y + cam.h + 60) continue;
    ctx.fillStyle = '#7a5c38';
    ctx.fillRect(d.x - 8, d.y - 46, 16, 92);
    ctx.fillStyle = '#96744a';
    for (let p = 0; p < 4; p++) ctx.fillRect(d.x - 14, d.y - 42 + p * 24, 28, 5);
  }
  // structures, traps, rafts, nodes, animals, npcs, player
  for (const s of world.structures) drawStructure(ctx, s, cam, now);
  for (const t of world.traps) drawTrap(ctx, t, cam);
  for (const r of world.rafts) drawRaft(ctx, r, cam);
  for (const n of world.nodes) drawNode(ctx, n, cam, now);
  for (const a of world.animals) drawRabbit(ctx, a, cam, now);
  for (const w of world.wolves) drawWolf(ctx, w, cam, now);
  for (const s of world.sharks) drawShark(ctx, s, cam, now);
  drawMara(ctx, world.mara, cam, now);
  drawPlayer(ctx, player, cam, now);
  // particles + damage floats
  drawParticles(ctx, world, cam);
  drawFloats(ctx, world, cam);
  // cave mouth marker on Ore Isle
  if (!player.inCave) {
    const m = CAVE.mouth;
    if (m.x > cam.x - 80 && m.x < cam.x + cam.w + 80 && m.y > cam.y - 80 && m.y < cam.y + cam.h + 80) {
      ctx.fillStyle = '#241a12';
      ctx.beginPath(); ctx.ellipse(m.x, m.y, 34, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2c1c';
      ctx.beginPath(); ctx.ellipse(m.x, m.y + 4, 24, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e9d9a6';
      ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Cave mouth', m.x, m.y - 34);
    }
  }
  // night darkness + lights
  if (dl < 0.95) {
    ctx.fillStyle = 'rgba(6,16,34,' + ((1 - dl) * 0.55).toFixed(3) + ')';
    ctx.fillRect(cam.x - 40, cam.y - 40, cam.w + 80, cam.h + 80);
    ctx.globalCompositeOperation = 'lighter';
    const lights = [];
    for (const s of world.structures) if (s.type === 'campfire' && s.lit) lights.push([s.x, s.y, 190]);
    if (player.torchLit) lights.push([player.x, player.y, 170]);
    for (const [lx, ly, lr] of lights) {
      const g = ctx.createRadialGradient(lx, ly, 8, lx, ly, lr);
      g.addColorStop(0, 'rgba(255,170,60,0.34)');
      g.addColorStop(0.6, 'rgba(255,120,40,0.12)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

function drawIsland(ctx, isl, cam, world, now) {
  if (isl.cx + isl.rx < cam.x - 80 || isl.cx - isl.rx > cam.x + cam.w + 80 ||
      isl.cy + isl.ry < cam.y - 80 || isl.cy - isl.ry > cam.y + cam.h + 80) return;
  // sand ring
  ctx.fillStyle = '#e9d9a6';
  ctx.beginPath(); ctx.ellipse(isl.cx, isl.cy, isl.rx, isl.ry, 0, 0, Math.PI * 2); ctx.fill();
  // inner ground
  const inner = isl.kind === 'rocky' ? '#9a938a' : isl.kind === 'meadow' ? '#7fae62' : '#5d8a4a';
  ctx.fillStyle = inner;
  ctx.beginPath(); ctx.ellipse(isl.cx, isl.cy, isl.rx * 0.86, isl.ry * 0.86, 0, 0, Math.PI * 2); ctx.fill();
  // texture speckles, deterministic
  for (let i = 0; i < 90; i++) {
    const a = hash2(i, 21, 3) * Math.PI * 2, r = Math.sqrt(hash2(i, 22, 3)) * 0.84;
    const x = isl.cx + Math.cos(a) * isl.rx * r, y = isl.cy + Math.sin(a) * isl.ry * r;
    if (x < cam.x - 20 || x > cam.x + cam.w + 20 || y < cam.y - 20 || y > cam.y + cam.h + 20) continue;
    ctx.fillStyle = hash2(i, 23, 3) > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.arc(x, y, 3 + hash2(i, 24, 3) * 7, 0, Math.PI * 2); ctx.fill();
  }
  if (isl.kind === 'meadow') {
    for (let i = 0; i < 40; i++) {
      const a = hash2(i, 31, 3) * Math.PI * 2, r = Math.sqrt(hash2(i, 32, 3)) * 0.8;
      const x = isl.cx + Math.cos(a) * isl.rx * r, y = isl.cy + Math.sin(a) * isl.ry * r;
      if (x < cam.x - 20 || x > cam.x + cam.w + 20 || y < cam.y - 20 || y > cam.y + cam.h + 20) continue;
      ctx.fillStyle = ['#ff6b4a', '#e8a33d', '#f2e6b8'][i % 3];
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // island name label
  ctx.fillStyle = 'rgba(16,32,31,0.75)';
  ctx.font = '600 13px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(isl.name, isl.cx, isl.cy - isl.ry * 0.55);
}

function drawNode(ctx, n, cam, now) {
  if (n.x < cam.x - 60 || n.x > cam.x + cam.w + 60 || n.y < cam.y - 60 || n.y > cam.y + cam.h + 60) return;
  if (n.respawn > 0) return; // regrowing
  const sway = Math.sin(now * 1.1 + n.seed) * 2;
  if (n.type === 'tree') {
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(n.x - 4, n.y - 6, 8, 26);
    ctx.fillStyle = n.hp < n.maxHp ? '#4e7a3a' : '#3f7040';
    ctx.beginPath(); ctx.arc(n.x + sway, n.y - 22, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#548c46';
    ctx.beginPath(); ctx.arc(n.x - 12 + sway, n.y - 12, 14, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(n.x + 13 + sway, n.y - 12, 13, 0, Math.PI * 2); ctx.fill();
  } else if (n.type === 'rock') {
    ctx.fillStyle = '#8d8578';
    ctx.beginPath(); ctx.ellipse(n.x, n.y, 20, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a8a094';
    ctx.beginPath(); ctx.ellipse(n.x - 5, n.y - 5, 11, 7, -0.4, 0, Math.PI * 2); ctx.fill();
  } else if (n.type === 'bush') {
    ctx.fillStyle = '#2f6b34';
    ctx.beginPath(); ctx.arc(n.x, n.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c94f5e';
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + n.seed;
      ctx.beginPath(); ctx.arc(n.x + Math.cos(a) * 9, n.y + Math.sin(a) * 7, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (n.type === 'resin') {
    ctx.fillStyle = '#5a4632';
    ctx.fillRect(n.x - 4, n.y - 4, 8, 22);
    ctx.fillStyle = '#2e6b4f';
    ctx.beginPath(); ctx.arc(n.x, n.y - 18, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a33d';
    ctx.beginPath(); ctx.arc(n.x + 8, n.y - 6, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(n.x - 9, n.y + 2, 3.4, 0, Math.PI * 2); ctx.fill();
  } else if (n.type === 'vinebush') {
    ctx.strokeStyle = '#3f7040'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(n.x - 10 + i * 7, n.y + 12);
      ctx.quadraticCurveTo(n.x - 12 + i * 7 + sway, n.y - 8, n.x - 6 + i * 7, n.y - 18);
      ctx.stroke();
    }
    ctx.fillStyle = '#7fae62';
    ctx.beginPath(); ctx.arc(n.x, n.y - 16, 8, 0, Math.PI * 2); ctx.fill();
  } else if (n.type === 'ore') {
    ctx.fillStyle = '#7c7568';
    ctx.beginPath(); ctx.ellipse(n.x, n.y, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d98a4a';
    ctx.beginPath(); ctx.arc(n.x - 5, n.y - 3, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(n.x + 6, n.y + 2, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  if (n.hp < n.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(n.x - 14, n.y - 34, 28, 4);
    ctx.fillStyle = '#e8a33d';
    ctx.fillRect(n.x - 14, n.y - 34, 28 * (n.hp / n.maxHp), 4);
  }
}

function drawStructure(ctx, s, cam, now) {
  if (s.x < cam.x - 80 || s.x > cam.x + cam.w + 80 || s.y < cam.y - 80 || s.y > cam.y + cam.h + 80) return;
  if (s.type === 'campfire') {
    ctx.fillStyle = '#6b6b66';
    ctx.beginPath(); ctx.ellipse(s.x, s.y + 8, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a4632';
    ctx.fillRect(s.x - 12, s.y + 2, 24, 5);
    ctx.fillRect(s.x - 12, s.y + 6, 24, 5);
    if (s.lit) {
      const fl = 1 + Math.sin(now * 9 + s.x) * 0.15;
      ctx.fillStyle = '#ff9a3d';
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 26 * fl);
      ctx.quadraticCurveTo(s.x + 10, s.y - 6, s.x, s.y + 2);
      ctx.quadraticCurveTo(s.x - 10, s.y - 6, s.x, s.y - 26 * fl);
      ctx.fill();
      ctx.fillStyle = '#ffd23d';
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 14 * fl);
      ctx.quadraticCurveTo(s.x + 5, s.y - 2, s.x, s.y + 2);
      ctx.quadraticCurveTo(s.x - 5, s.y - 2, s.x, s.y - 14 * fl);
      ctx.fill();
    }
  } else if (s.type === 'forge') {
    ctx.fillStyle = '#5d5648';
    ctx.fillRect(s.x - 22, s.y - 18, 44, 30);
    ctx.fillStyle = '#3d372e';
    ctx.fillRect(s.x - 10, s.y - 6, 20, 12);
    ctx.fillStyle = '#ff9a3d';
    ctx.fillRect(s.x - 7, s.y - 3, 14, 6);
    ctx.fillStyle = '#8d8578';
    ctx.fillRect(s.x - 26, s.y - 24, 8, 10);
  } else if (s.type === 'ship') {
    // the escape ship, built at the Home dock
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath(); ctx.moveTo(s.x - 46, s.y); ctx.lineTo(s.x + 46, s.y);
    ctx.lineTo(s.x + 30, s.y + 20); ctx.lineTo(s.x - 30, s.y + 20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a6f4d';
    ctx.fillRect(s.x - 2, s.y - 52, 4, 54);
    ctx.fillStyle = '#fff6dc';
    ctx.beginPath(); ctx.moveTo(s.x + 2, s.y - 50); ctx.lineTo(s.x + 2, s.y - 14);
    ctx.lineTo(s.x + 34, s.y - 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff6b4a';
    ctx.beginPath(); ctx.arc(s.x + 2, s.y - 54, 5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTrap(ctx, t, cam) {
  if (t.x < cam.x - 40 || t.x > cam.x + cam.w + 40 || t.y < cam.y - 40 || t.y > cam.y + cam.h + 40) return;
  ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(t.x, t.y, 12, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(t.x - 12, t.y); ctx.lineTo(t.x + 12, t.y); ctx.stroke();
  if (t.armed) {
    ctx.fillStyle = '#e8a33d';
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('snare', t.x, t.y - 16);
  } else if (t.caught) {
    ctx.fillStyle = '#ff6b4a';
    ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('caught!', t.x, t.y - 16);
  }
}

function drawRaft(ctx, r, cam) {
  if (r.x < cam.x - 80 || r.x > cam.x + cam.w + 80 || r.y < cam.y - 80 || r.y > cam.y + cam.h + 80) return;
  ctx.save();
  ctx.translate(r.x, r.y); ctx.rotate(r.angle);
  ctx.fillStyle = '#8a6f4d';
  for (let i = -2; i <= 2; i++) ctx.fillRect(-26, i * 11 - 5, 52, 9);
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(-26, -26, 4, 52); ctx.fillRect(22, -26, 4, 52);
  if (r.hasSail) {
    ctx.fillStyle = '#fff6dc';
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -46); ctx.lineTo(26, -6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(-1, -48, 3, 44);
  }
  ctx.restore();
  if (r.hp < r.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(r.x - 24, r.y - 38, 48, 5);
    ctx.fillStyle = '#ff6b4a'; ctx.fillRect(r.x - 24, r.y - 38, 48 * (r.hp / r.maxHp), 5);
  }
}

/* ---------- the cave ---------- */

function drawCave(ctx, cam, world, player, now) {
  ctx.fillStyle = '#171009';
  ctx.fillRect(cam.x - 40, cam.y - 40, cam.w + 80, cam.h + 80);
  // rock floor speckles
  for (let i = 0; i < 120; i++) {
    const x = hash2(i, 41, 7) * CAVE.w, y = hash2(i, 42, 7) * CAVE.h;
    if (x < cam.x - 20 || x > cam.x + cam.w + 20 || y < cam.y - 20 || y > cam.y + cam.h + 20) continue;
    ctx.fillStyle = hash2(i, 43, 7) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(x, y, 2 + hash2(i, 44, 7) * 6, 0, Math.PI * 2); ctx.fill();
  }
  // walls
  ctx.strokeStyle = '#2e2418'; ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, CAVE.w - 26, CAVE.h - 26);
  // stalactites
  for (let i = 0; i < 14; i++) {
    const x = 80 + hash2(i, 45, 7) * (CAVE.w - 160), y = 30 + hash2(i, 46, 7) * 60;
    ctx.fillStyle = '#3a2c1c';
    ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.lineTo(x, y + 26); ctx.closePath(); ctx.fill();
  }
  // ore veins + crystal
  for (const o of world.caveOre) {
    if (o.x < cam.x - 60 || o.x > cam.x + cam.w + 60 || o.y < cam.y - 60 || o.y > cam.y + cam.h + 60) continue;
    if (o.crystal) {
      const pulse = 0.7 + Math.sin(now * 2.4) * 0.3;
      ctx.fillStyle = 'rgba(255,220,120,' + (0.25 * pulse).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(o.x, o.y, 46 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.moveTo(o.x, o.y - 22); ctx.lineTo(o.x + 12, o.y); ctx.lineTo(o.x, o.y + 22); ctx.lineTo(o.x - 12, o.y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8a33d';
      ctx.beginPath(); ctx.moveTo(o.x, o.y - 12); ctx.lineTo(o.x + 6, o.y); ctx.lineTo(o.x, o.y + 12); ctx.lineTo(o.x - 6, o.y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e9d9a6'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Sun Crystal', o.x, o.y - 30);
    } else {
      ctx.fillStyle = '#4a4238';
      ctx.beginPath(); ctx.ellipse(o.x, o.y, 20, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d98a4a';
      ctx.beginPath(); ctx.arc(o.x - 5, o.y - 3, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(o.x + 6, o.y + 3, 3.6, 0, Math.PI * 2); ctx.fill();
      if (o.hp < o.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(o.x - 14, o.y - 28, 28, 4);
        ctx.fillStyle = '#e8a33d'; ctx.fillRect(o.x - 14, o.y - 28, 28 * (o.hp / o.maxHp), 4);
      }
    }
  }
  // exit marker
  ctx.fillStyle = '#e9d9a6'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Exit to Ore Isle', 90, 40);
  // bats, player, particles in the dark
  for (const b of world.caveBats) drawBat(ctx, b, cam, now);
  drawPlayer(ctx, player, cam, now);
  drawParticles(ctx, world, cam);
  drawFloats(ctx, world, cam);
  // darkness with a torch hole (or a tiny hole without one)
  const radius = player.torchLit ? 175 : 55;
  const g = ctx.createRadialGradient(player.x, player.y, 10, player.x, player.y, radius);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(cam.x - 40, cam.y - 40, cam.w + 80, cam.h + 80);
  if (player.torchLit) {
    ctx.globalCompositeOperation = 'lighter';
    const tg = ctx.createRadialGradient(player.x, player.y, 8, player.x, player.y, 150);
    tg.addColorStop(0, 'rgba(255,170,60,0.30)');
    tg.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = tg;
    ctx.beginPath(); ctx.arc(player.x, player.y, 150, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
}

function drawMinimap(ctx, world, player) {
  ctx.clearRect(0, 0, 180, 120);
  ctx.fillStyle = '#0f5e66'; ctx.fillRect(0, 0, 180, 120);
  const sx = 180 / CONFIG.worldW, sy = 120 / CONFIG.worldH;
  for (const isl of ISLANDS) {
    ctx.fillStyle = isl.kind === 'rocky' ? '#9a938a' : isl.kind === 'meadow' ? '#7fae62' : '#5d8a4a';
    ctx.beginPath(); ctx.ellipse(isl.cx * sx, isl.cy * sy, isl.rx * sx, isl.ry * sy, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ff6b4a';
  if (player.inCave) {
    ctx.fillRect(2720 * sx - 3, 620 * sy - 3, 6, 6);
  } else {
    ctx.beginPath(); ctx.arc(player.x * sx, player.y * sy, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#e8a33d';
  const m = world.mara;
  if (m && m.state !== 'gone') { ctx.beginPath(); ctx.arc(m.x * sx, m.y * sy, 3, 0, Math.PI * 2); ctx.fill(); }
  if (world.questsDone >= 3 || (world.mara && world.mara.state === 'joined')) {
    // chart revealed: mark the cave mouth
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(CAVE.mouth.x * sx - 2, CAVE.mouth.y * sy - 2, 4, 4);
  }
}
