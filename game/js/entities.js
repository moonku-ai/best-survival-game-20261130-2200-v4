'use strict';
/* Tidebound Isles — creatures and effects: player, wolves, bats, sharks, rabbits,
   Mara the companion, particles and damage numbers. */

function makePlayer() {
  return {
    x: 800, y: 860, vx: 0, vy: 0, angle: -Math.PI / 2, moving: false,
    hp: 100, hunger: 100, stam: 100,
    inv: { wood: 0, stone: 0, vine: 0, resin: 0, berry: 0, meat: 0, cooked: 0, ore: 0, metal: 0, crystal: 0, sailcloth: 0 },
    tools: { axe: false, spear: false, pickaxe: false },
    torch: 0, torchLit: false, torchFuel: 0,
    onRaft: null, inCave: false, caveX: 700, caveY: 700,
    attackCd: 0, attackAnim: 0, hurtT: 0, dead: false,
    gatherTarget: null, gatherProg: 0,
    smeltT: 0, cookT: 0, buildT: 0,
  };
}

function addInv(player, item, n) { player.inv[item] = (player.inv[item] || 0) + n; }
function hasCost(inv, cost) {
  for (const k of Object.keys(cost)) if ((inv[k] || 0) < cost[k]) return false;
  return true;
}
function payCost(inv, cost) {
  for (const k of Object.keys(cost)) inv[k] -= cost[k];
}

/* ---------- drawing: player ---------- */

function drawPlayer(ctx, p, cam, now) {
  if (p.dead) return;
  const bob = p.moving ? Math.sin(now * 10) * 2 : Math.sin(now * 2) * 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.hurtT > 0) ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now * 30);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  // legs
  ctx.fillStyle = '#3d2f22';
  const lp = p.moving ? Math.sin(now * 10) * 5 : 0;
  ctx.fillRect(-8, 2 + lp, 6, 10);
  ctx.fillRect(2, 2 - lp, 6, 10);
  // body: teal tunic
  ctx.fillStyle = '#17877b';
  ctx.beginPath(); ctx.roundRect(-11, -12 + bob * 0.3, 22, 20, 6); ctx.fill();
  ctx.fillStyle = '#0f5e66';
  ctx.fillRect(-11, 2 + bob * 0.3, 22, 4);
  // head + hair
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(0, -19 + bob * 0.3, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3220';
  ctx.beginPath(); ctx.arc(0, -21 + bob * 0.3, 9, Math.PI, Math.PI * 2); ctx.fill();
  // facing indicator: a small nose / eyes toward angle
  ctx.fillStyle = '#10201f';
  ctx.beginPath(); ctx.arc(Math.cos(p.angle) * 4, -19 + bob * 0.3 + Math.sin(p.angle) * 4, 1.6, 0, Math.PI * 2); ctx.fill();
  // spear in hand
  if (p.tools.spear) {
    ctx.save();
    ctx.rotate(p.angle + (p.attackAnim > 0 ? -0.9 + p.attackAnim * 2.2 : 0.5));
    ctx.strokeStyle = '#8a6f4d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(30, 0); ctx.stroke();
    ctx.fillStyle = '#cfd6dd';
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(38, -4); ctx.lineTo(38, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // torch flame
  if (p.torchLit) {
    ctx.fillStyle = '#ff9a3d';
    ctx.beginPath(); ctx.arc(12, -8, 6 + Math.sin(now * 12) * 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(12, -8, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* ---------- drawing: creatures ---------- */

function drawRabbit(ctx, a, cam, now) {
  if (a.x < cam.x - 40 || a.x > cam.x + cam.w + 40 || a.y < cam.y - 40 || a.y > cam.y + cam.h + 40) return;
  const hop = a.state === 'flee' ? Math.abs(Math.sin(now * 14)) * -6 : Math.sin(now * 3 + a.x) * -1.5;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(a.x, a.y + 8, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = a.flash > 0 ? '#ffffff' : '#cbb59a';
  ctx.beginPath(); ctx.ellipse(a.x, a.y + hop, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(a.x + 8, a.y - 4 + hop, 6, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#cbb59a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(a.x + 4, a.y - 8 + hop); ctx.lineTo(a.x + 3, a.y - 18 + hop); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(a.x + 8, a.y - 8 + hop); ctx.lineTo(a.x + 9, a.y - 18 + hop); ctx.stroke();
  ctx.fillStyle = '#10201f';
  ctx.beginPath(); ctx.arc(a.x + 10, a.y - 5 + hop, 1.4, 0, Math.PI * 2); ctx.fill();
}

function drawWolf(ctx, w, cam, now) {
  if (w.x < cam.x - 60 || w.x > cam.x + cam.w + 60 || w.y < cam.y - 60 || w.y > cam.y + cam.h + 60) return;
  const run = w.state === 'chase' ? Math.sin(now * 12) * 3 : 0;
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 10, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = w.flash > 0 ? '#ffffff' : (w.alpha ? '#8a8f9e' : '#5d616e');
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 10, 0, 0, Math.PI * 2); ctx.fill();
  const hx = Math.cos(w.angle) * 18, hy = Math.sin(w.angle) * 10;
  ctx.beginPath(); ctx.arc(hx, hy - 4, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx - 4, hy - 10); ctx.lineTo(hx - 7, hy - 18); ctx.lineTo(hx - 1, hy - 11); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx + 4, hy - 10); ctx.lineTo(hx + 7, hy - 18); ctx.lineTo(hx + 1, hy - 11); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath(); ctx.arc(hx + Math.cos(w.angle) * 4 - 2, hy - 6, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hx + Math.cos(w.angle) * 4 + 2, hy - 6, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = w.flash > 0 ? '#ffffff' : '#5d616e'; ctx.lineWidth = 4;
  const legSwing = run;
  ctx.beginPath(); ctx.moveTo(-10, 6); ctx.lineTo(-12, 12 + legSwing); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10, 6); ctx.lineTo(12, 12 - legSwing); ctx.stroke();
  ctx.restore();
  if (w.hp < w.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(w.x - 16, w.y - 26, 32, 4);
    ctx.fillStyle = '#ff5a3c'; ctx.fillRect(w.x - 16, w.y - 26, 32 * (w.hp / w.maxHp), 4);
  }
}

function drawBat(ctx, b, cam, now) {
  if (b.x < cam.x - 50 || b.x > cam.x + cam.w + 50 || b.y < cam.y - 50 || b.y > cam.y + cam.h + 50) return;
  const flap = Math.sin(now * 16 + b.x) * 0.7;
  ctx.save();
  ctx.translate(b.x, b.y + Math.sin(now * 3 + b.y) * 3);
  ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#4a3a5e';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-18, -8 - flap * 8); ctx.lineTo(-10, 4); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, -8 - flap * 8); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath(); ctx.arc(-2, -1, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -1, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawShark(ctx, s, cam, now) {
  if (s.x < cam.x - 90 || s.x > cam.x + cam.w + 90 || s.y < cam.y - 90 || s.y > cam.y + cam.h + 90) return;
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.fillStyle = s.flash > 0 ? '#ffffff' : '#6b7d8c';
  ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-18, -10); ctx.lineTo(-26, 0); ctx.lineTo(-18, 10); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(4, -18); ctx.lineTo(10, -8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8eef2';
  ctx.beginPath(); ctx.ellipse(2, 4, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#10201f';
  ctx.beginPath(); ctx.arc(16, -3, 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // dorsal fin above the waterline reads as the threat before it arrives
  ctx.strokeStyle = 'rgba(107,125,140,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(s.x - 4, s.y - 6); ctx.lineTo(s.x + 2, s.y - 16); ctx.lineTo(s.x + 8, s.y - 6); ctx.stroke();
  if (s.hp < s.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(s.x - 20, s.y - 26, 40, 4);
    ctx.fillStyle = '#ff5a3c'; ctx.fillRect(s.x - 20, s.y - 26, 40 * (s.hp / s.maxHp), 4);
  }
}

function drawMara(ctx, m, cam, now) {
  if (!m || m.state === 'gone') return;
  if (m.x < cam.x - 60 || m.x > cam.x + cam.w + 60 || m.y < cam.y - 60 || m.y > cam.y + cam.h + 60) return;
  const bob = Math.sin(now * 2 + 1) * 1;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(m.x, m.y + 12, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c94f5e';
  ctx.beginPath(); ctx.roundRect(m.x - 10, m.y - 10 + bob * 0.3, 20, 20, 6); ctx.fill();
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(m.x, m.y - 17 + bob * 0.3, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(m.x, m.y - 19 + bob * 0.3, 8.5, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8a33d';
  ctx.beginPath(); ctx.arc(m.x, m.y - 26 + bob * 0.3, 3, 0, Math.PI * 2); ctx.fill();
  if (m.state === 'stranded') {
    ctx.fillStyle = '#fff6dc';
    ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Mara, stranded', m.x, m.y - 34);
    ctx.fillStyle = '#ff6b4a';
    ctx.beginPath(); ctx.arc(m.x + 16, m.y - 30, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillText('!', m.x + 16, m.y - 27);
  } else {
    ctx.fillStyle = '#7fd4c7';
    ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Mara', m.x, m.y - 32);
  }
}

/* ---------- particles & floats ---------- */

function spawnParticles(world, x, y, n, color, speed) {
  for (let i = 0; i < n; i++) {
    if (world.particles.length > 500) return;
    const a = Math.random() * Math.PI * 2, s = (speed || 60) * (0.4 + Math.random() * 0.8);
    world.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20,
      life: 0.5 + Math.random() * 0.5, maxLife: 1, color, size: 2 + Math.random() * 3,
    });
  }
}
function drawParticles(ctx, world, cam) {
  for (const p of world.particles) {
    if (p.x < cam.x - 20 || p.x > cam.x + cam.w + 20 || p.y < cam.y - 20 || p.y > cam.y + cam.h + 20) continue;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}
function addFloat(world, x, y, text, color) {
  world.floats.push({ x, y, text, color: color || '#fff6dc', life: 1.1, maxLife: 1.1 });
}
function drawFloats(ctx, world, cam) {
  ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const f of world.floats) {
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - (1.1 - f.life) * 34);
  }
  ctx.globalAlpha = 1;
}

/* ---------- creature AI (pure update functions, testable) ---------- */

function updateWolf(w, world, player, dt) {
  w.flash = Math.max(0, w.flash - dt);
  w.biteCd = Math.max(0, w.biteCd - dt);
  const d = dist(w.x, w.y, player.x, player.y);
  const aggro = 420;
  if (player.dead || player.inCave) { w.state = 'wander'; }
  else if (d < aggro) w.state = 'chase';
  else if (d > aggro + 160) w.state = 'wander';
  if (w.state === 'chase') {
    w.angle = angleTo(w.x, w.y, player.x, player.y);
    const sp = CONFIG.wolfSpeed * (w.alpha ? 1.15 : 1);
    w.x += Math.cos(w.angle) * sp * dt;
    w.y += Math.sin(w.angle) * sp * dt;
    if (d < 30 && w.biteCd <= 0) {
      w.biteCd = 1.3;
      hurtPlayer(player, world, CONFIG.wolfDmg, 'A wolf bites you');
    }
  } else {
    w.wanderT -= dt;
    if (w.wanderT <= 0) { w.wanderT = 2 + Math.random() * 3; w.angle = Math.random() * Math.PI * 2; }
    w.x += Math.cos(w.angle) * 40 * dt;
    w.y += Math.sin(w.angle) * 40 * dt;
    if (!isLand(w.x, w.y)) { w.x -= Math.cos(w.angle) * 80 * dt; w.y -= Math.sin(w.angle) * 80 * dt; }
  }
  w.x = clamp(w.x, 40, CONFIG.worldW - 40);
  w.y = clamp(w.y, 40, CONFIG.worldH - 40);
}

function updateBat(b, world, player, dt) {
  b.flash = Math.max(0, b.flash - dt);
  b.biteCd = Math.max(0, (b.biteCd || 0) - dt);
  const d = dist(b.x, b.y, player.x, player.y);
  if (player.dead || !player.inCave) { b.state = 'roam'; }
  else if (d < 300) b.state = 'chase';
  else b.state = 'roam';
  if (b.state === 'chase') {
    b.angle = angleTo(b.x, b.y, player.x, player.y);
    b.x += Math.cos(b.angle) * CONFIG.batSpeed * dt;
    b.y += Math.sin(b.angle) * CONFIG.batSpeed * dt;
    if (d < 26 && b.biteCd <= 0) {
      b.biteCd = 1.1;
      hurtPlayer(player, world, CONFIG.batDmg, 'A cave bat bites you');
    }
  } else {
    b.wanderT -= dt;
    if (b.wanderT <= 0) { b.wanderT = 1.5 + Math.random() * 2.5; b.angle = Math.random() * Math.PI * 2; }
    b.x += Math.cos(b.angle) * 55 * dt;
    b.y += Math.sin(b.angle) * 55 * dt;
    b.x = clamp(b.x, 50, CAVE.w - 50);
    b.y = clamp(b.y, 50, CAVE.h - 50);
  }
}

function updateShark(s, world, player, dt) {
  s.flash = Math.max(0, s.flash - dt);
  s.biteCd = Math.max(0, s.biteCd - dt);
  s.wanderT -= dt;
  const inWater = !player.inCave && !isLand(player.x, player.y) && !player.onRaft;
  const onRaft = player.onRaft;
  let tx = null, ty = null;
  if (inWater && dist(s.x, s.y, player.x, player.y) < 340) { tx = player.x; ty = player.y; }
  else if (onRaft && dist(s.x, s.y, player.onRaft.x, player.onRaft.y) < 300) { tx = player.onRaft.x; ty = player.onRaft.y; }
  if (tx !== null) {
    s.angle = angleTo(s.x, s.y, tx, ty);
    s.x += Math.cos(s.angle) * CONFIG.sharkSpeed * dt;
    s.y += Math.sin(s.angle) * CONFIG.sharkSpeed * dt;
    const d = dist(s.x, s.y, tx, ty);
    if (d < 34 && s.biteCd <= 0) {
      s.biteCd = 1.6;
      if (inWater) hurtPlayer(player, world, CONFIG.sharkDmg, 'A shark bites you');
      else if (onRaft) {
        player.onRaft.hp -= 8;
        addFloat(world, player.onRaft.x, player.onRaft.y - 20, '-8 raft', '#ff6b4a');
        AudioSys.play('hurt');
        if (player.onRaft.hp <= 0) {
          toast(world, 'Your raft broke apart. Swim for shore.');
          disembarkRaft(player, world, true);
        }
      }
    }
  } else {
    if (s.wanderT <= 0) { s.wanderT = 3 + Math.random() * 4; s.angle = Math.random() * Math.PI * 2; }
    s.x += Math.cos(s.angle) * 46 * dt;
    s.y += Math.sin(s.angle) * 46 * dt;
    if (isLand(s.x, s.y)) { s.angle += Math.PI; s.x += Math.cos(s.angle) * 90 * dt; s.y += Math.sin(s.angle) * 90 * dt; }
    s.x = clamp(s.x, 60, CONFIG.worldW - 60);
    s.y = clamp(s.y, 60, CONFIG.worldH - 60);
  }
}

function updateRabbit(a, world, player, dt) {
  a.flash = Math.max(0, a.flash - dt);
  a.wanderT -= dt;
  const d = dist(a.x, a.y, player.x, player.y);
  if (!player.dead && !player.inCave && d < 110) {
    a.state = 'flee';
    a.angle = angleTo(player.x, player.y, a.x, a.y);
    a.x += Math.cos(a.angle) * 120 * dt;
    a.y += Math.sin(a.angle) * 120 * dt;
  } else {
    a.state = 'graze';
    if (a.wanderT <= 0) { a.wanderT = 2 + Math.random() * 3; a.angle = Math.random() * Math.PI * 2; }
    a.x += Math.cos(a.angle) * 22 * dt;
    a.y += Math.sin(a.angle) * 22 * dt;
  }
  if (!isLand(a.x, a.y)) { a.x -= Math.cos(a.angle) * 60 * dt; a.y -= Math.sin(a.angle) * 60 * dt; }
  a.x = clamp(a.x, 40, CONFIG.worldW - 40);
  a.y = clamp(a.y, 40, CONFIG.worldH - 40);
}

function updateMara(m, world, player, dt) {
  if (!m || m.state !== 'joined' || player.dead) return;
  m.atkCd = Math.max(0, m.atkCd - dt);
  m.gatherT -= dt;
  const tx = player.x - Math.cos(player.angle) * 46, ty = player.y - Math.sin(player.angle) * 46;
  const d = dist(m.x, m.y, tx, ty);
  if (d > 18) {
    const a = angleTo(m.x, m.y, tx, ty);
    const sp = Math.min(190, d * 3);
    m.x += Math.cos(a) * sp * dt;
    m.y += Math.sin(a) * sp * dt;
    if (!player.inCave && !isLand(m.x, m.y)) { m.x -= Math.cos(a) * sp * dt; m.y -= Math.sin(a) * sp * dt; }
  }
  // fight the nearest threat
  let target = null, best = 140;
  const foes = player.inCave ? world.caveBats : world.wolves;
  for (const f of foes) {
    const dd = dist(m.x, m.y, f.x, f.y);
    if (dd < best) { best = dd; target = f; }
  }
  if (target && m.atkCd <= 0) {
    m.atkCd = 1.0;
    target.hp -= CONFIG.maraDmg;
    target.flash = 0.15;
    spawnParticles(world, target.x, target.y, 6, '#ffd23d', 70);
    if (target.hp <= 0) killFoe(world, player, target);
  }
  // gather wood from a nearby tree now and then
  if (m.gatherT <= 0) {
    m.gatherT = 24;
    let tree = null;
    for (const n of world.nodes) {
      if (n.type === 'tree' && n.respawn <= 0 && dist(m.x, m.y, n.x, n.y) < 160) { tree = n; break; }
    }
    if (tree) {
      addInv(player, 'wood', 1);
      toast(world, 'Mara gathered 1 wood.');
    }
  }
}

function killFoe(world, player, foe) {
  spawnParticles(world, foe.x, foe.y, 16, '#ff6b4a', 110);
  if (foe.kind === 'wolf') {
    world.wolves = world.wolves.filter((w) => w !== foe);
    world.score += CONFIG.scoreWolf;
    world.kills++;
    addFloat(world, foe.x, foe.y - 10, '+' + CONFIG.scoreWolf, '#e8a33d');
    if (Math.random() < 0.6) { addInv(player, 'meat', 1); toast(world, 'Wolf down. Got 1 raw meat.'); }
  } else if (foe.kind === 'bat') {
    world.caveBats = world.caveBats.filter((b) => b !== foe);
    world.score += CONFIG.scoreBat;
    world.kills++;
    addFloat(world, foe.x, foe.y - 10, '+' + CONFIG.scoreBat, '#e8a33d');
    if (world.quest && world.quest.id === 'q2') {
      world.quest.bats = (world.quest.bats || 0) + 1;
      toast(world, 'Bats defeated: ' + world.quest.bats + '/3');
      if (world.quest.bats >= 3) completeQuest(world, player);
    }
    // a fresh bat flutters in after a while
    setTimeout(() => { if (world.caveBats.length < 5) spawnBat(world); }, 20000);
  } else if (foe.kind === 'shark') {
    world.sharks = world.sharks.filter((s) => s !== foe);
    world.score += CONFIG.scoreShark;
    world.kills++;
    addFloat(world, foe.x, foe.y - 10, '+' + CONFIG.scoreShark, '#e8a33d');
    setTimeout(() => {
      if (world.sharks.length < 3) world.sharks.push({
        kind: 'shark', x: 1400 + Math.random() * 1200, y: 1100 + Math.random() * 500,
        hp: CONFIG.sharkHp, maxHp: CONFIG.sharkHp, angle: 0, state: 'patrol', target: null, biteCd: 0, flash: 0, wanderT: 0,
      });
    }, 30000);
  }
}

function spawnBat(world) {
  world.caveBats.push({
    kind: 'bat', x: 200 + Math.random() * (CAVE.w - 400), y: 150 + Math.random() * (CAVE.h - 300),
    hp: CONFIG.batHp, maxHp: CONFIG.batHp, angle: Math.random() * Math.PI * 2,
    state: 'roam', wanderT: 0, flash: 0, biteCd: 0,
  });
}

function hurtPlayer(player, world, dmg, msg) {
  if (player.dead || player.hurtT > 0.25) return;
  player.hp -= dmg;
  player.hurtT = 0.6;
  addFloat(world, player.x, player.y - 24, '-' + dmg, '#ff5a3c');
  AudioSys.play('hurt');
  if (msg) toast(world, msg);
  if (player.hp <= 0) {
    player.hp = 0;
    player.dead = true;
  }
}

function disembarkRaft(player, world, broke) {
  const r = player.onRaft;
  if (!r) return;
  player.onRaft = null;
  if (broke) {
    world.rafts = world.rafts.filter((x) => x !== r);
    // player is left swimming where the raft sank
  }
  player.x = clamp(player.x, 40, CONFIG.worldW - 40);
  player.y = clamp(player.y, 40, CONFIG.worldH - 40);
}

function toast(world, msg) {
  if (typeof window !== 'undefined' && window.__toast) window.__toast(msg);
}
