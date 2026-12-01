'use strict';
/* Tidebound Isles — game: state machine, input, loop, HUD, crafting, quests, dialog,
   self-test and the debug API the playtest harness uses. Loaded last. */

const canvas = document.getElementById('cv');
const ctx = canvas.getContext('2d');
const mapCv = document.getElementById('map');
const mapCtx = mapCv.getContext('2d');

const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '7', 10) || 7;
const SHOT = params.get('shot') || null;
const SELFTEST = params.get('selftest') === '1';

let world = makeWorld(SEED);
let player = makePlayer();
let screen = 'title'; // title | play | pause | dead | win
let cam = { x: 0, y: 0, w: 1280, h: 720 };
let keys = {};
let mouse = { x: 0, y: 0, down: false, clicked: false };
let now = 0; // seconds since boot, game clock for animation
let lastTs = 0;
let trauma = 0;
let reducedMotion = false;
try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
let bestScore = 0;
try { bestScore = parseInt(localStorage.getItem('tidebound-best') || '0', 10) || 0; } catch (e) {}
let fpsFrames = 0, fpsTime = 0, fpsVal = 0;
let nightSpawned = false;

function saveBest() {
  try { localStorage.setItem('tidebound-best', String(Math.max(bestScore, world.score))); } catch (e) {}
}

/* ---------- toasts ---------- */
window.__toast = function (msg) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 3) box.removeChild(box.firstChild);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3600);
};
function toastMsg(m) { window.__toast(m); }

/* ---------- quests ---------- */
const QUESTS = [
  { id: 'q1', title: 'Timber for a sail', text: 'Bring Mara 10 wood. She will sew you a sail.', need: { wood: 10 }, reward: { sailcloth: 1 }, rewardText: 'Mara sews you a sailcloth.' },
  { id: 'q2', title: 'Clear the bats', text: 'Defeat 3 cave bats under Ore Isle. Mara pays in metal.', need: {}, bats: 0, reward: { metal: 2 }, rewardText: 'Mara hands you 2 metal ingots.' },
  { id: 'q3', title: 'The Sun Crystal', text: 'Bring Mara the Sun Crystal from the deep cave.', need: { crystal: 1 }, reward: {}, rewardText: 'Mara marks the cave on your chart. The way home is open.' },
];
function currentQuest() { return world.quest || null; }
function startQuest(i) {
  world.quest = Object.assign({}, QUESTS[i]);
  if (world.quest.id === 'q2') world.quest.bats = 0;
  renderQuests();
}
function completeQuest(w, p) {
  const q = w.quest;
  if (!q) return;
  if (q.reward) for (const k of Object.keys(q.reward)) addInv(p, k, q.reward[k]);
  w.score += CONFIG.scoreQuest;
  w.questsDone++;
  addFloat(w, p.x, p.y - 30, '+' + CONFIG.scoreQuest + ' quest', '#e8a33d');
  AudioSys.play('quest');
  toastMsg('Quest complete: ' + q.title + ' ' + q.rewardText);
  const idx = QUESTS.findIndex((x) => x.id === q.id);
  w.quest = null;
  if (idx >= 0 && idx + 1 < QUESTS.length) startQuest(idx + 1);
  else renderQuests();
}
function checkQuestTurnIn() {
  const q = world.quest;
  if (!q || !q.need) return false;
  if (Object.keys(q.need).length === 0) return false;
  if (hasCost(player.inv, q.need)) {
    payCost(player.inv, q.need);
    completeQuest(world, player);
    return true;
  }
  return false;
}

/* ---------- HUD ---------- */
const el = (id) => document.getElementById(id);
function renderQuests() {
  const list = el('questList');
  let html = '';
  const done = world.questsDone;
  const names = ['Timber for a sail', 'Clear the bats', 'The Sun Crystal'];
  for (let i = 0; i < 3; i++) {
    if (i < done) html += '<div class="q done">' + names[i] + ' (done)</div>';
    else if (world.quest && QUESTS[i].id === world.quest.id) {
      let prog = '';
      if (world.quest.id === 'q1') prog = ' (' + (player.inv.wood || 0) + '/10 wood, talk to Mara)';
      if (world.quest.id === 'q2') prog = ' (' + (world.quest.bats || 0) + '/3 bats)';
      if (world.quest.id === 'q3') prog = ' (bring the crystal to Mara)';
      html += '<div class="q"><span class="who">Mara:</span> ' + world.quest.text + prog + '</div>';
    }
  }
  if (!world.quest && done === 0 && (!world.mara || world.mara.state === 'stranded')) {
    html += '<div class="q">Someone is stranded on Green Isle, south across the water.</div>';
  }
  if (done >= 3) html += '<div class="q">All quests done. Build the escape ship at the Home dock.</div>';
  if (!html) html = '<div class="q">Reach the shore camp and gather wood.</div>';
  list.innerHTML = html;
}
function renderInv() {
  const box = el('inv');
  let html = '';
  for (const k of Object.keys(ITEMS)) {
    const n = player.inv[k] || 0;
    html += '<span class="chip' + (n === 0 ? ' zero' : '') + '">' + ITEMS[k].icon + ' ' + ITEMS[k].name + ' <b>' + n + '</b></span>';
  }
  if (player.tools.axe) html += '<span class="chip">🪓 Axe</span>';
  if (player.tools.spear) html += '<span class="chip">🔱 Spear</span>';
  if (player.tools.pickaxe) html += '<span class="chip">⛏️ Pickaxe</span>';
  if (player.torch > 0) html += '<span class="chip">🔥 Torch x' + player.torch + '</span>';
  box.innerHTML = html;
}
function renderCraft() {
  const list = el('recipeList');
  let html = '';
  for (const r of RECIPES) {
    if (r.id === 'raft' && world.rafts.length > 0 && player.raftsBuilt) continue;
    const known = Object.keys(r.cost).some((k) => (player.inv[k] || 0) > 0) || r.id === 'axe' || r.id === 'campfire';
    if (!known) continue;
    const afford = hasCost(player.inv, r.cost);
    const costStr = Object.keys(r.cost).map((k) => costLabel(k, r.cost[k])).join(' + ');
    let owned = '';
    if (r.id === 'axe' && player.tools.axe) owned = ' (owned)';
    if (r.id === 'spear' && player.tools.spear) owned = ' (owned)';
    if (r.id === 'pickaxe' && player.tools.pickaxe) owned = ' (owned)';
    html += '<div class="recipe"><div><div class="nm">' + r.name + owned + '</div><div class="cost">' + costStr + '</div><div class="desc">' + r.desc + '</div></div>' +
      '<button type="button" data-recipe="' + r.id + '"' + (afford && !owned ? '' : ' disabled') + '>Craft</button></div>';
  }
  if (world.rafts.length === 0 || !player.onRaft) {
    // ship recipe shown at the dock
    const nearDock = dist(player.x, player.y, DOCKS.home.x, DOCKS.home.y) < 120;
    if (nearDock) {
      const afford = hasCost(player.inv, SHIP_COST);
      html += '<div class="recipe"><div><div class="nm">Escape ship</div><div class="cost">' +
        Object.keys(SHIP_COST).map((k) => costLabel(k, SHIP_COST[k])).join(' + ') +
        '</div><div class="desc">Build it at this dock and sail home. This is the win.</div></div>' +
        '<button type="button" data-recipe="ship"' + (afford ? '' : ' disabled') + '>Build</button></div>';
    }
  }
  if (!html) html = '<div class="sub">Gather something first: a recipe appears once you hold one of its materials.</div>';
  list.innerHTML = html;
  list.querySelectorAll('button[data-recipe]').forEach((b) => {
    b.addEventListener('click', () => craft(b.getAttribute('data-recipe')));
  });
}
function costLabel(k, n) { return n + ' ' + ITEMS[k].name.toLowerCase(); }
function updateHud() {
  el('hpBar').firstElementChild.style.width = clamp(player.hp, 0, 100) + '%';
  el('huBar').firstElementChild.style.width = clamp(player.hunger, 0, 100) + '%';
  el('stBar').firstElementChild.style.width = clamp(player.stam, 0, 100) + '%';
  el('hpNum').textContent = Math.ceil(player.hp);
  el('huNum').textContent = Math.ceil(player.hunger);
  el('stNum').textContent = Math.ceil(player.stam);
  el('dayLbl').textContent = 'Day ' + world.day;
  el('phaseLbl').textContent = phaseName(world.time) + (player.inCave ? ' (in the cave)' : '') + (player.onRaft ? ' (sailing)' : '');
  el('scoreLine').textContent = 'Score ' + fmtInt(world.score) + '   ·   Best ' + fmtInt(Math.max(bestScore, world.score));
  const tr = el('torchRow');
  if (player.torch > 0 || player.torchLit) {
    tr.style.display = '';
    el('torchFill').style.width = clamp(player.torchFuel / CONFIG.torchFuel * 100, 0, 100) + '%';
    el('torchNum').textContent = Math.ceil(player.torchFuel) + 's';
  } else tr.style.display = 'none';
  drawMinimap(mapCtx, world, player);
}
function setPrompt(html) {
  const p = el('prompt');
  if (!html) { p.classList.add('hidden'); p.innerHTML = ''; return; }
  p.classList.remove('hidden');
  p.innerHTML = html;
}

/* ---------- crafting ---------- */
function craft(id) {
  if (id === 'ship') {
    if (!hasCost(player.inv, SHIP_COST)) { toastMsg('Not enough materials for the ship.'); return false; }
    if (dist(player.x, player.y, DOCKS.home.x, DOCKS.home.y) > 120) { toastMsg('Build the ship at the Home dock.'); return false; }
    payCost(player.inv, SHIP_COST);
    world.structures.push({ type: 'ship', x: DOCKS.home.x, y: DOCKS.home.y - 10 });
    world.shipBuilt = true;
    world.score += CONFIG.scoreShip;
    AudioSys.play('win');
    winGame('You built the escape ship and sailed for home. Mara waves from the dock as the isles shrink behind you.');
    return true;
  }
  const r = RECIPES.find((x) => x.id === id);
  if (!r) return false;
  if ((id === 'axe' && player.tools.axe) || (id === 'spear' && player.tools.spear) || (id === 'pickaxe' && player.tools.pickaxe)) return false;
  if (!hasCost(player.inv, r.cost)) { toastMsg('Missing materials for ' + r.name + '.'); return false; }
  // validate placement before paying: a failed craft must cost nothing
  if (id === 'campfire' && player.inCave) { toastMsg('No room for a fire in the cave.'); return false; }
  if (id === 'sail' && world.rafts.length === 0) { toastMsg('Build a raft first.'); return false; }
  payCost(player.inv, r.cost);
  world.stats.crafted++;
  if (id === 'axe') player.tools.axe = true;
  else if (id === 'spear') player.tools.spear = true;
  else if (id === 'pickaxe') player.tools.pickaxe = true;
  else if (id === 'torch') { player.torch++; player.torchFuel = CONFIG.torchFuel; }
  else if (id === 'campfire') {
    world.structures.push({ type: 'campfire', x: player.x + 40, y: player.y + 30, lit: true });
    toastMsg('Campfire built. Cook meat and sleep here.');
  } else if (id === 'snare') {
    world.traps.push({ x: player.x + 30, y: player.y + 20, armed: true, caught: false, timer: CONFIG.trapCatchMin + Math.random() * (CONFIG.trapCatchMax - CONFIG.trapCatchMin) });
    toastMsg('Snare set. Check back later.');
  } else if (id === 'raft') {
    const shore = nearestShorePoint(player.x, player.y);
    world.rafts.push({ x: shore.x, y: shore.y, angle: 0, hp: CONFIG.raftHp, maxHp: CONFIG.raftHp, hasSail: false });
    player.raftsBuilt = true;
    toastMsg('Raft built at the shore. Press R to board.');
  } else if (id === 'sail') {
    const raft = world.rafts[0];
    raft.hasSail = true;
    toastMsg('Sail raised. The raft is much faster now.');
  } else if (id === 'forge') {
    world.structures.push({ type: 'forge', x: player.x + 40, y: player.y + 30 });
    toastMsg('Forge built. Smelt ore into metal here.');
  }
  AudioSys.play('craft');
  spawnParticles(world, player.x, player.y, 10, '#e8a33d', 70);
  renderInv(); renderCraft();
  return true;
}
function nearestShorePoint(x, y) {
  // walk outward from the player until water, then step back onto the shore
  for (let r = 0; r < 200; r += 8) {
    const a = Math.atan2(y - 800, x - 800);
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (!isLand(px, py)) return { x: clamp(px - Math.cos(a) * 20, 40, CONFIG.worldW - 40), y: clamp(py - Math.sin(a) * 20, 40, CONFIG.worldH - 40) };
  }
  return { x, y };
}

/* ---------- dialog ---------- */
function showDialog(who, text, buttons) {
  el('dlgWho').textContent = who;
  el('dlgTxt').textContent = text;
  const box = el('dlgBtns');
  box.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = b.label;
    if (b.primary) btn.className = 'primary';
    btn.addEventListener('click', () => { hideDialog(); b.fn && b.fn(); });
    box.appendChild(btn);
  }
  el('dialog').style.display = 'block';
}
function hideDialog() { el('dialog').style.display = 'none'; }
function maraDialog() {
  const m = world.mara;
  if (m.state === 'stranded') {
    const have = player.inv.cooked || 0;
    showDialog('Mara', 'Three days on this rock, and my boat is driftwood now. I am Mara. I can sew, I can mend, and I know these waters. Feed me and I will walk with you, and I have work that pays.',
      have >= 3
        ? [{ label: 'Give 3 cooked meat', primary: true, fn: () => {
            player.inv.cooked -= 3; m.state = 'joined';
            AudioSys.play('quest');
            toastMsg('Mara joins you. She will gather wood and fight beside you.');
            startQuest(0); renderInv(); renderQuests();
          } },
          { label: 'Not yet' }]
        : [{ label: 'Cook 3 meat first (campfire)', primary: true },
           { label: 'Leave' }]);
  } else if (m.state === 'joined') {
    const q = world.quest;
    if (q && q.id === 'q1') {
      if ((player.inv.wood || 0) >= 10) {
        showDialog('Mara', 'That is good timber, straight and dry. Give it here and I will sew your sail before the sun moves.',
          [{ label: 'Hand over 10 wood', primary: true, fn: () => { payCost(player.inv, { wood: 10 }); completeQuest(world, player); renderInv(); } },
           { label: 'Keep gathering' }]);
      } else {
        showDialog('Mara', 'Ten pieces of wood, straight and dry, and I will sew you a sail. You carry ' + (player.inv.wood || 0) + ' so far.',
          [{ label: 'Understood', primary: true }]);
      }
    } else if (q && q.id === 'q2') {
      showDialog('Mara', 'The cave under Ore Isle hums with bats. Clear three of them and I will pay you in iron I pulled from the rock myself. Bats defeated: ' + (q.bats || 0) + '/3.',
        [{ label: 'On my way', primary: true }]);
    } else if (q && q.id === 'q3') {
      if ((player.inv.crystal || 0) >= 1) {
        showDialog('Mara', 'The Sun Crystal. It drinks the light and gives it back. With this I can mark every reef on your chart. Take it, the way home is open now.',
          [{ label: 'Hand over the Sun Crystal', primary: true, fn: () => { payCost(player.inv, { crystal: 1 }); completeQuest(world, player); renderInv(); } },
           { label: 'Not yet' }]);
      } else {
        showDialog('Mara', 'Deep in the cave, past the bats, a crystal grows that holds sunlight. Bring it to me.',
          [{ label: 'Understood', primary: true }]);
      }
    } else {
      showDialog('Mara', 'The ship still needs building. Iron from the cave, wood from the trees, and the sail I sewed you. The Home dock is where she takes shape.',
        [{ label: 'Right', primary: true }]);
    }
  }
}

/* ---------- interaction ---------- */
function nearestNode(x, y, maxD, inCave) {
  let best = null, bd = maxD * maxD;
  const list = inCave ? world.caveOre : world.nodes;
  for (const n of list) {
    if (n.respawn > 0) continue;
    if (inCave && n.hp <= 0) continue;
    const d = dist2(x, y, n.x, n.y);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function gatherHit(node, inCave) {
  const p = player;
  const needPick = node.type === 'ore' || node.crystal;
  if (needPick && !p.tools.pickaxe) {
    toastMsg('You need a pickaxe to mine this.');
    p.gatherTarget = null; p.gatherProg = 0;
    return;
  }
  node.hp--;
  AudioSys.play(node.type === 'ore' || node.crystal ? 'mine' : 'chop');
  spawnParticles(world, node.x, node.y, 8, node.type === 'ore' ? '#d98a4a' : '#7fae62', 80);
  world.stats.gathered++;
  if (node.hp > 0) return;
  // node depleted: yield + respawn timer
  const mult = p.tools.axe && node.type === 'tree' ? 2 : 1;
  if (node.crystal) {
    addInv(p, 'crystal', 1);
    toastMsg('Sun Crystal secured. Take it to Mara.');
    addFloat(world, node.x, node.y - 10, '+1 Sun Crystal', '#ffe9a8');
    world.caveOre = world.caveOre.filter((o) => o !== node);
  } else if (node.type === 'tree') { addInv(p, 'wood', 2 * mult); addFloat(world, node.x, node.y - 10, '+' + (2 * mult) + ' wood', '#e9d9a6'); }
  else if (node.type === 'rock') { addInv(p, 'stone', 2); addFloat(world, node.x, node.y - 10, '+2 stone', '#cfd6dd'); }
  else if (node.type === 'bush') { addInv(p, 'berry', 3); addFloat(world, node.x, node.y - 10, '+3 berries', '#c94f5e'); }
  else if (node.type === 'resin') { addInv(p, 'resin', 2); addFloat(world, node.x, node.y - 10, '+2 resin', '#e8a33d'); }
  else if (node.type === 'vinebush') { addInv(p, 'vine', 2); addFloat(world, node.x, node.y - 10, '+2 vines', '#7fae62'); }
  else if (node.type === 'ore' || inCave) { addInv(p, 'ore', 2); addFloat(world, node.x, node.y - 10, '+2 iron ore', '#d98a4a'); }
  node.hp = node.maxHp;
  if (!inCave) node.respawn = CONFIG.nodeRespawn;
  else world.caveOre = world.caveOre.filter((o) => o !== node);
  p.gatherTarget = null; p.gatherProg = 0;
  renderInv();
}
function tryInteract() {
  const p = player;
  if (p.inCave) {
    const node = nearestNode(p.x, p.y, 80, true);
    if (node) { p.gatherTarget = node; return; }
    if (dist(p.x, p.y, 90, 40) < 70) { exitCave(); return; }
    return;
  }
  // Mara
  if (world.mara && world.mara.state !== 'gone' && dist(p.x, p.y, world.mara.x, world.mara.y) < 70) { maraDialog(); return; }
  // cave mouth
  if (dist(p.x, p.y, CAVE.mouth.x, CAVE.mouth.y) < 60) { enterCave(); return; }
  // raft boarding
  for (const r of world.rafts) {
    if (dist(p.x, p.y, r.x, r.y) < 70) { boardRaft(r); return; }
  }
  // campfire: cook
  for (const s of world.structures) {
    if (s.type === 'campfire' && dist(p.x, p.y, s.x, s.y) < 80) {
      if ((p.inv.meat || 0) > 0) { p.inv.meat--; addInv(p, 'cooked', 1); world.stats.cooked++; AudioSys.play('eat'); toastMsg('Cooked 1 meat over the fire.'); renderInv(); }
      else toastMsg('No raw meat to cook. Hunt rabbits or wolves first.');
      return;
    }
    if (s.type === 'forge' && dist(p.x, p.y, s.x, s.y) < 80) {
      if ((p.inv.ore || 0) > 0) { p.smeltT = 3; toastMsg('Smelting ore...'); }
      else toastMsg('Bring iron ore to smelt.');
      return;
    }
  }
  // trap with a catch
  for (const t of world.traps) {
    if (t.caught && dist(p.x, p.y, t.x, t.y) < 60) {
      t.caught = false; t.armed = true; t.timer = CONFIG.trapCatchMin + Math.random() * (CONFIG.trapCatchMax - CONFIG.trapCatchMin);
      addInv(p, 'meat', 2); AudioSys.play('eat');
      toastMsg('Snare caught a rabbit: +2 raw meat.'); renderInv();
      return;
    }
  }
  // gather node
  const node = nearestNode(p.x, p.y, 80, false);
  if (node) { p.gatherTarget = node; return; }
  // eat berries directly
  if ((p.inv.berry || 0) > 0 && p.hunger < 95) {
    p.inv.berry--; p.hunger = clamp(p.hunger + 18, 0, 100); p.hp = clamp(p.hp + 2, 0, 100);
    AudioSys.play('eat'); toastMsg('Ate berries. +18 hunger.'); renderInv();
  }
}
function enterCave() {
  if (!player.tools.pickaxe) { toastMsg('The cave is dark and the rock is hard. Bring a pickaxe and a torch.'); }
  player.inCave = true;
  player.caveX = 120; player.caveY = 120;
  player.x = 120; player.y = 120;
  if (world.caveBats.length === 0) { for (let i = 0; i < 5; i++) spawnBat(world); }
  toastMsg('You duck into the cave. It is dark. Light a torch with F.');
}
function exitCave() {
  player.inCave = false;
  player.x = CAVE.mouth.x; player.y = CAVE.mouth.y + 50;
  player.caveX = 120; player.caveY = 120;
  toastMsg('Back under the open sky.');
}
function boardRaft(r) {
  player.onRaft = r;
  toastMsg('Aboard. Steer with WASD. Press R near land to step off.');
  AudioSys.play('splash');
}
function attack() {
  const p = player;
  if (p.attackCd > 0 || p.dead) return;
  p.attackCd = CONFIG.attackCd;
  p.attackAnim = 1;
  const range = CONFIG.attackRange;
  const dmg = p.tools.spear ? CONFIG.spearDmg : CONFIG.fistDmg;
  const foes = p.inCave ? world.caveBats : world.wolves.concat(world.sharks).concat(world.animals);
  let hit = false;
  for (const f of foes.slice()) {
    const d = dist(p.x, p.y, f.x, f.y);
    if (d > range + 20) continue;
    const ang = angleTo(p.x, p.y, f.x, f.y);
    let da = Math.abs(ang - p.angle);
    if (da > Math.PI) da = Math.PI * 2 - da;
    if (da > CONFIG.attackArc && d > 34) continue;
    f.hp -= dmg;
    f.flash = 0.15;
    addFloat(world, f.x, f.y - 12, '-' + dmg, '#ffd23d');
    spawnParticles(world, f.x, f.y, 8, '#ffd23d', 90);
    hit = true;
    if (f.hp <= 0) {
      if (f.kind === 'rabbit') {
        world.animals = world.animals.filter((a) => a !== f);
        addInv(p, 'meat', 2);
        toastMsg('Rabbit caught: +2 raw meat.');
        setTimeout(() => { if (world.animals.length < 10) world.animals.push(makeRabbit(2, Math.random)); }, 25000);
      } else killFoe(world, p, f);
    }
  }
  if (hit) { AudioSys.play('chop'); trauma = Math.min(1, trauma + 0.25); }
  renderInv();
}

/* ---------- update ---------- */
function stepGame(dt) {
  const p = player;
  now += dt;
  // clock
  world.time += dt;
  if (world.time >= CONFIG.dayLength) {
    world.time -= CONFIG.dayLength;
    world.day++;
    world.score += CONFIG.scorePerDay;
    nightSpawned = false;
    toastMsg('Day ' + world.day + ' breaks over the isles. +' + CONFIG.scorePerDay + ' score.');
  }
  const ph = phaseOf(world.time);
  // wolf spawns at night
  if (ph === 'night' && !nightSpawned) {
    nightSpawned = true;
    const n = CONFIG.wolfNightBase + Math.floor(world.day / 2);
    for (let i = 0; i < n; i++) spawnWolfNear(p);
    toastMsg('Wolves prowl tonight. Keep a fire or a spear close.');
  }
  if (ph !== 'night') nightSpawned = false;
  // needs
  const drain = ph === 'night' ? CONFIG.hungerNight : CONFIG.hungerDay;
  p.hunger = clamp(p.hunger - drain * dt, 0, 100);
  if (p.hunger <= 0) { p.hp -= CONFIG.starveDps * dt; if (p.hp <= 0) { p.hp = 0; p.dead = true; } }
  // torch
  if (p.torchLit) {
    p.torchFuel -= dt;
    if (p.torchFuel <= 0) {
      p.torchLit = false; p.torchFuel = 0;
      toastMsg('Your torch burned out.');
      if (p.torch > 0) { p.torch--; p.torchFuel = CONFIG.torchFuel; p.torchLit = true; toastMsg('Lit a fresh torch.'); }
    }
  }
  // movement
  let mx = 0, my = 0;
  if (keys['KeyW'] || keys['ArrowUp']) my -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) my += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
  const sprint = (keys['ShiftLeft'] || keys['ShiftRight']) && p.stam > 1 && (mx || my);
  if (mx || my) {
    const len = Math.hypot(mx, my);
    mx /= len; my /= len;
    p.angle = Math.atan2(my, mx);
    p.moving = true;
  } else p.moving = false;
  let speed = CONFIG.playerSpeed * (sprint ? CONFIG.sprintMul : 1);
  const inWater = !p.inCave && !isLand(p.x, p.y) && !p.onRaft;
  if (p.onRaft) speed = p.onRaft.hasSail ? CONFIG.raftSailSpeed : CONFIG.raftSpeed;
  else if (inWater) speed = CONFIG.swimSpeed;
  else if (p.inCave) speed = CONFIG.playerSpeed * 0.92;
  if (p.onRaft) {
    p.onRaft.angle = Math.atan2(my, mx) || p.onRaft.angle;
    p.onRaft.x += mx * speed * dt;
    p.onRaft.y += my * speed * dt;
    p.onRaft.x = clamp(p.onRaft.x, 40, CONFIG.worldW - 40);
    p.onRaft.y = clamp(p.onRaft.y, 40, CONFIG.worldH - 40);
    p.x = p.onRaft.x; p.y = p.onRaft.y;
    world.stats.sailed += speed * dt;
    if (mx || my) { p.stam = clamp(p.stam + 4 * dt, 0, 100); }
  } else {
    const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
    if (p.inCave) {
      p.x = clamp(nx, 40, CAVE.w - 40);
      p.y = clamp(ny, 40, CAVE.h - 40);
    } else {
      p.x = clamp(nx, 40, CONFIG.worldW - 40);
      p.y = clamp(ny, 40, CONFIG.worldH - 40);
    }
    if (sprint) p.stam = clamp(p.stam - CONFIG.sprintDrain * dt, 0, 100);
    else if (!inWater) p.stam = clamp(p.stam + CONFIG.sprintRegen * dt, 0, 100);
    if (inWater) {
      p.stam = clamp(p.stam - CONFIG.swimDrain * dt, 0, 100);
      if (p.stam <= 0) { p.hp -= 3 * dt; if (p.hp <= 0) { p.hp = 0; p.dead = true; } }
      if (Math.random() < dt * 0.5) spawnParticles(world, p.x, p.y + 8, 1, '#bfe8ea', 20);
    }
  }
  // gathering
  if (p.gatherTarget && keys['KeyE']) {
    p.gatherProg += dt / CONFIG.gatherTime;
    if (p.gatherProg >= 1) gatherHit(p.gatherTarget, p.inCave);
  } else {
    p.gatherProg = 0;
    if (!keys['KeyE']) p.gatherTarget = null;
  }
  // mouse aim + click attack
  if (mouse.x || mouse.y) {
    const wx = cam.x + mouse.x, wy = cam.y + mouse.y;
    if (dist(p.x, p.y, wx, wy) > 30) p.angle = angleTo(p.x, p.y, wx, wy);
  }
  if (mouse.clicked) { mouse.clicked = false; attack(); }
  if (keys['Space']) { attack(); keys['Space'] = false; }
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.attackAnim = Math.max(0, p.attackAnim - dt * 3);
  p.hurtT = Math.max(0, p.hurtT - dt);
  // smelting
  if (p.smeltT > 0) {
    p.smeltT -= dt;
    if (p.smeltT <= 0 && (p.inv.ore || 0) > 0) {
      p.inv.ore--; addInv(p, 'metal', 1); world.stats.smelted++;
      AudioSys.play('craft');
      toastMsg('Smelted 1 metal. (' + (p.inv.metal || 0) + ' metal)');
      renderInv();
    }
  }
  // nodes respawn
  for (const n of world.nodes) if (n.respawn > 0) n.respawn -= dt;
  // traps
  for (const t of world.traps) {
    if (t.armed && !t.caught) {
      t.timer -= dt;
      if (t.timer <= 0) { t.caught = true; toastMsg('Your snare caught something.'); }
    }
  }
  // creatures
  for (const w of world.wolves.slice()) updateWolf(w, world, p, dt);
  for (const b of world.caveBats.slice()) updateBat(b, world, p, dt);
  for (const s of world.sharks.slice()) updateShark(s, world, p, dt);
  for (const a of world.animals.slice()) updateRabbit(a, world, p, dt);
  updateMara(world.mara, world, p, dt);
  // particles + floats
  for (const pt of world.particles) { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 60 * dt; }
  world.particles = world.particles.filter((pt) => pt.life > 0);
  for (const f of world.floats) f.life -= dt;
  world.floats = world.floats.filter((f) => f.life > 0);
  // camera
  const tx = clamp(p.x - cam.w / 2, 0, Math.max(0, (p.inCave ? CAVE.w : CONFIG.worldW) - cam.w));
  const ty = clamp(p.y - cam.h / 2, 0, Math.max(0, (p.inCave ? CAVE.h : CONFIG.worldH) - cam.h));
  cam.x = lerp(cam.x, tx, 1 - Math.pow(0.001, dt));
  cam.y = lerp(cam.y, ty, 1 - Math.pow(0.001, dt));
  trauma = Math.max(0, trauma - dt * 1.6);
  if (p.dead) dieGame();
  AudioSys.musicTick(now, ph === 'night');
}
function spawnWolfNear(p) {
  const a = Math.random() * Math.PI * 2, r = 480 + Math.random() * 220;
  let x = clamp(p.x + Math.cos(a) * r, 60, CONFIG.worldW - 60);
  let y = clamp(p.y + Math.sin(a) * r, 60, CONFIG.worldH - 60);
  if (!isLand(x, y)) { x = p.x + Math.cos(a) * 200; y = p.y + Math.sin(a) * 200; }
  world.wolves.push({
    kind: 'wolf', x, y, hp: CONFIG.wolfHp, maxHp: CONFIG.wolfHp, angle: a,
    state: 'chase', wanderT: 0, flash: 0, biteCd: 0, alpha: false,
  });
}

function dieGame() {
  if (screen !== 'play') return;
  screen = 'dead';
  saveBest();
  el('overTitle').textContent = 'The tide took you';
  el('overText').textContent = 'Day ' + world.day + ', score ' + fmtInt(world.score) + '. You gathered ' + world.stats.gathered + ' times, crafted ' + world.stats.crafted + ' things, finished ' + world.questsDone + ' quests and defeated ' + world.kills + ' creatures. The isles keep your story.';
  el('over').classList.remove('hidden');
  document.exitPointerLock && document.exitPointerLock();
}
function winGame(text) {
  if (screen !== 'play') return;
  screen = 'win';
  saveBest();
  el('overTitle').textContent = 'You sailed home';
  el('overText').textContent = text + ' Final score ' + fmtInt(world.score) + ' on day ' + world.day + ', ' + world.kills + ' creatures defeated, ' + world.questsDone + ' quests finished.';
  el('over').classList.remove('hidden');
}

/* ---------- render ---------- */
function render() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  cam.w = w; cam.h = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const shX = reducedMotion ? 0 : (Math.random() * 2 - 1) * trauma * trauma * 7;
  const shY = reducedMotion ? 0 : (Math.random() * 2 - 1) * trauma * trauma * 7;
  ctx.save();
  ctx.translate(-cam.x + shX, -cam.y + shY);
  if (player.inCave) {
    drawCave(ctx, cam, world, player, now);
  } else {
    drawWorld(ctx, cam, world, player, now);
  }
  ctx.restore();
  // gather progress bar
  const g = el('gather');
  if (player.gatherTarget && keys['KeyE'] && player.gatherProg > 0) {
    g.classList.remove('hidden');
    el('gatherFill').style.width = Math.round(player.gatherProg * 100) + '%';
    el('gatherLbl').textContent = 'Gathering...';
  } else g.classList.add('hidden');
  updateHud();
}

/* ---------- prompts ---------- */
function updatePrompt() {
  if (screen !== 'play') { setPrompt(''); return; }
  const p = player;
  if (p.inCave) {
    const node = nearestNode(p.x, p.y, 80, true);
    if (node) { setPrompt('<kbd>E</kbd> hold to mine ' + (node.crystal ? 'the Sun Crystal' : 'iron ore')); return; }
    if (dist(p.x, p.y, 90, 40) < 70) { setPrompt('<kbd>E</kbd> climb out of the cave'); return; }
    setPrompt(''); return;
  }
  if (world.mara && world.mara.state !== 'gone' && dist(p.x, p.y, world.mara.x, world.mara.y) < 70) { setPrompt('<kbd>E</kbd> talk to Mara'); return; }
  if (dist(p.x, p.y, CAVE.mouth.x, CAVE.mouth.y) < 60) { setPrompt('<kbd>E</kbd> enter the cave'); return; }
  if (p.onRaft) {
    const near = isLand(p.x + 60, p.y) || isLand(p.x - 60, p.y) || isLand(p.x, p.y + 60) || isLand(p.x, p.y - 60);
    if (near) { setPrompt('<kbd>R</kbd> step ashore'); return; }
    setPrompt(''); return;
  }
  for (const r of world.rafts) if (dist(p.x, p.y, r.x, r.y) < 70) { setPrompt('<kbd>E</kbd> board the raft'); return; }
  for (const s of world.structures) {
    if (s.type === 'campfire' && dist(p.x, p.y, s.x, s.y) < 80) { setPrompt('<kbd>E</kbd> cook meat' + ((p.inv.meat || 0) > 0 ? ' (' + p.inv.meat + ' raw)' : ' (no raw meat)') + ' &nbsp;·&nbsp; <kbd>Z</kbd> sleep till dawn'); return; }
    if (s.type === 'forge' && dist(p.x, p.y, s.x, s.y) < 80) { setPrompt('<kbd>E</kbd> smelt ore into metal' + ((p.inv.ore || 0) > 0 ? ' (' + p.inv.ore + ' ore)' : ' (no ore)')); return; }
  }
  for (const t of world.traps) if (t.caught && dist(p.x, p.y, t.x, t.y) < 60) { setPrompt('<kbd>E</kbd> collect the snare catch'); return; }
  const node = nearestNode(p.x, p.y, 80, false);
  if (node) {
    const names = { tree: 'a tree', rock: 'a rock', bush: 'a berry bush', resin: 'a resin tree', vinebush: 'a vine tangle', ore: 'an iron vein' };
    setPrompt('<kbd>E</kbd> hold to gather ' + (names[node.type] || 'resources')); return;
  }
  if ((player.inv.berry || 0) > 0 && player.hunger < 90) { setPrompt('<kbd>E</kbd> eat berries'); return; }
  setPrompt('');
}

/* ---------- main loop ---------- */
function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (dt > 0.1) dt = 0.1;
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 1) { fpsVal = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0; el('fpsTag').textContent = (screen === 'play' && !SHOT) ? fpsVal + ' fps' : ''; }
  if (screen === 'play') {
    // fixed timestep, 60 Hz
    let acc = dt;
    let steps = 0;
    while (acc > 0 && steps < 5) {
      const s = Math.min(acc, 1 / 60);
      stepGame(s);
      acc -= s; steps++;
      if (screen !== 'play') break;
    }
    render();
    updatePrompt();
  }
}

/* ---------- screens & input ---------- */
function showScreen(name) {
  screen = name;
  for (const id of ['title', 'howto', 'pause', 'over']) el(id).classList.add('hidden');
  if (name === 'title') el('title').classList.remove('hidden');
  else if (name === 'howto') el('howto').classList.remove('hidden');
  else if (name === 'pause') el('pause').classList.remove('hidden');
}
function startGame() {
  world = makeWorld(SEED);
  player = makePlayer();
  screen = 'play';
  nightSpawned = false;
  trauma = 0;
  for (const id of ['title', 'howto', 'pause', 'over']) el(id).classList.add('hidden');
  hideDialog();
  el('craft').style.display = 'none';
  renderInv(); renderCraft(); renderQuests(); updateHud();
  AudioSys.ensure();
  if (SHOT) stageShot(SHOT);
  toastMsg('Wash ashore. Gather wood and stone, then press Q to craft.');
}

el('playBtn').addEventListener('click', startGame);
el('howBtn').addEventListener('click', () => showScreen('howto'));
el('howClose').addEventListener('click', () => showScreen('title'));
el('resumeBtn').addEventListener('click', () => { el('pause').classList.add('hidden'); screen = 'play'; });
el('quitBtn').addEventListener('click', () => { showScreen('title'); screen = 'title'; });
el('againBtn').addEventListener('click', startGame);
el('overTitle2').addEventListener('click', () => { showScreen('title'); screen = 'title'; });
el('muteBtn').addEventListener('click', () => AudioSys.setMuted(!AudioSys.muted));
if (AudioSys.muted) el('muteBtn').textContent = 'Sound: off';
try { el('bestLine').textContent = 'Best score on this machine: ' + fmtInt(bestScore) + '. The ship needs 10 metal, 20 wood and 1 sailcloth, built at the Home dock.'; } catch (e) {}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  keys[e.code] = true;
  if (screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) { startGame(); return; }
  if (screen === 'play') {
    if (e.code === 'KeyQ') {
      const c = el('craft');
      const open = c.style.display === 'block';
      c.style.display = open ? 'none' : 'block';
      if (!open) renderCraft();
    }
    if (e.code === 'KeyF') {
      if (player.torch > 0 && !player.torchLit) { player.torchLit = true; if (player.torchFuel <= 0) player.torchFuel = CONFIG.torchFuel; toastMsg('Torch lit.'); }
      else if (player.torchLit) { player.torchLit = false; toastMsg('Torch out.'); }
      else toastMsg('No torch. Craft one from wood and resin.');
    }
    if (e.code === 'KeyR' && player.onRaft) {
      const r = player.onRaft;
      const near = isLand(r.x + 70, r.y) || isLand(r.x - 70, r.y) || isLand(r.x, r.y + 70) || isLand(r.x, r.y - 70);
      if (near) { player.onRaft = null; toastMsg('Ashore.'); }
      else toastMsg('Too far from land to step off.');
    }
    if (e.code === 'KeyZ') {
      let fire = null;
      for (const s of world.structures) if (s.type === 'campfire' && dist(player.x, player.y, s.x, s.y) < 90) fire = s;
      if (fire && phaseOf(world.time) !== 'day') {
        world.time = 0; world.day++;
        player.hp = clamp(player.hp + 20, 0, 100);
        player.hunger = clamp(player.hunger - 30, 0, 100);
        toastMsg('You sleep by the fire till dawn. +20 health, -30 hunger.');
      } else if (fire) toastMsg('It is already day. No need to sleep.');
      else toastMsg('Sleep only beside a campfire.');
    }
    if (e.code === 'KeyE' && !keys._eHeld) { tryInteract(); }
    if (e.code === 'Escape') { screen = 'pause'; el('pause').classList.remove('hidden'); }
    if (e.code === 'Digit1') { /* reserved */ }
  } else if (screen === 'pause' && e.code === 'Escape') {
    el('pause').classList.add('hidden'); screen = 'play';
  }
  if (e.code === 'KeyE') keys._eHeld = true;
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyE') { keys._eHeld = false; player.gatherTarget = null; player.gatherProg = 0; }
});
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) { mouse.clicked = true; AudioSys.ensure(); }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play') { screen = 'pause'; el('pause').classList.remove('hidden'); }
});

/* ---------- shot staging (real game state, for screenshots) ---------- */
function stageShot(shot) {
  const p = player;
  if (shot === 'raft') {
    craftSilent('raft');
    p.inv.sailcloth = 1; p.inv.vine = 4; craftSilent('sail');
    const r = world.rafts[0];
    p.x = 1700; p.y = 1420; r.x = 1700; r.y = 1420; r.hp = r.maxHp; p.onRaft = r;
    world.time = 14; // morning
    const sh = world.sharks[0]; sh.x = 1880; sh.y = 1520; sh.biteCd = 3;
    const sh2 = world.sharks[1]; sh2.x = 1500; sh2.y = 1300; sh2.biteCd = 3;
    p.inv.wood = 14; p.inv.stone = 6; p.inv.berry = 4; p.inv.metal = 3;
    p.tools.spear = true; p.tools.axe = true;
  } else if (shot === 'cave') {
    p.tools.pickaxe = true; p.torch = 1; p.torchFuel = CONFIG.torchFuel; p.torchLit = true;
    p.inv.ore = 4; p.inv.metal = 2;
    enterCave();
    p.x = 700; p.y = 430;
    world.time = 20;
  } else if (shot === 'mara') {
    p.x = 1700; p.y = 1700;
    world.mara.state = 'joined';
    world.mara.x = 1760; world.mara.y = 1730;
    startQuest(0);
    p.inv.wood = 9; p.inv.berry = 5; p.inv.meat = 2;
    world.traps.push({ x: 1620, y: 1780, armed: true, caught: false, timer: 40 });
    world.time = 30; // late day, warm light
    p.tools.spear = true;
  } else if (shot === 'night') {
    p.x = 800; p.y = 860;
    p.tools.spear = true; p.tools.axe = true;
    p.inv.wood = 12; p.inv.cooked = 3; p.inv.berry = 4;
    world.time = CONFIG.dayLength * 0.78; // night
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      world.wolves.push({ kind: 'wolf', x: 800 + Math.cos(a) * 190, y: 860 + Math.sin(a) * 150, hp: CONFIG.wolfHp, maxHp: CONFIG.wolfHp, angle: a, state: 'chase', wanderT: 0, flash: 0, biteCd: 2.5, alpha: i === 0 });
    }
    world.structures.push({ type: 'forge', x: 880, y: 900 });
  }
  renderInv(); renderCraft(); renderQuests();
}
function craftSilent(id) {
  // craft without toasts/dialogs, used by shot staging and the self-test
  const r = RECIPES.find((x) => x.id === id);
  if (!r) return false;
  if (id === 'raft') {
    player.inv.wood = Math.max(player.inv.wood, 12); player.inv.vine = Math.max(player.inv.vine, 4);
  }
  if (!hasCost(player.inv, r.cost)) return false;
  payCost(player.inv, r.cost);
  if (id === 'axe') player.tools.axe = true;
  else if (id === 'spear') player.tools.spear = true;
  else if (id === 'pickaxe') player.tools.pickaxe = true;
  else if (id === 'torch') { player.torch++; player.torchFuel = CONFIG.torchFuel; }
  else if (id === 'raft') {
    world.rafts.push({ x: 800, y: 1150, angle: 0, hp: CONFIG.raftHp, maxHp: CONFIG.raftHp, hasSail: false });
    player.raftsBuilt = true;
  } else if (id === 'sail') { if (world.rafts[0]) world.rafts[0].hasSail = true; }
  else if (id === 'campfire') world.structures.push({ type: 'campfire', x: player.x + 40, y: player.y + 30, lit: true });
  else if (id === 'forge') world.structures.push({ type: 'forge', x: player.x + 40, y: player.y + 30 });
  else if (id === 'snare') world.traps.push({ x: player.x + 30, y: player.y + 20, armed: true, caught: false, timer: 60 });
  return true;
}

/* ---------- self-test (runs in the real browser) ---------- */
function runSelfTest() {
  const results = [];
  function check(name, fn) {
    try { const ok = fn(); results.push([name, !!ok]); }
    catch (e) { results.push([name + ' (threw ' + e.message + ')', false]); }
  }
  startGame();
  check('boots into play', () => screen === 'play');
  check('player spawns on Home Isle land', () => isLand(player.x, player.y));
  check('gather wood from a tree', () => {
    const t = world.nodes.find((n) => n.type === 'tree');
    player.x = t.x; player.y = t.y + 10;
    const before = player.inv.wood;
    for (let i = 0; i < 3; i++) { t.hp--; if (t.hp <= 0) gatherHit(t, false); }
    return player.inv.wood > before;
  });
  check('craft axe', () => { player.inv.wood = 5; player.inv.stone = 3; return craft('axe') && player.tools.axe; });
  check('craft spear', () => craft('spear') && player.tools.spear);
  check('craft pickaxe', () => { player.inv.wood = 5; player.inv.stone = 3; return craft('pickaxe') && player.tools.pickaxe; });
  check('craft torch and light it', () => {
    player.inv.resin = 2; player.inv.wood = 5;
    const ok = craft('torch') && player.torch === 1;
    player.torchLit = true; player.torchFuel = 120;
    return ok && player.torchLit;
  });
  check('enter cave, mine ore', () => {
    enterCave();
    const ore = world.caveOre.find((o) => !o.crystal);
    player.x = ore.x; player.y = ore.y + 10;
    const before = player.inv.ore;
    for (let i = 0; i < 4; i++) gatherHit(ore, true);
    return player.inCave && player.inv.ore > before;
  });
  check('smelt metal at a forge', () => {
    exitCave();
    player.inv.stone = 10; player.inv.ore = 6;
    craft('forge');
    player.inv.ore = 2;
    player.smeltT = 0.01;
    stepGame(0.05);
    return player.inv.metal >= 1;
  });
  check('craft raft and board it', () => {
    player.inv.wood = 15; player.inv.vine = 6;
    const ok = craft('raft');
    const r = world.rafts[0];
    player.x = r.x; player.y = r.y;
    boardRaft(r);
    return ok && !!player.onRaft;
  });
  check('sail across water', () => {
    keys['KeyD'] = true;
    const x0 = player.x;
    stepGame(1.0);
    keys['KeyD'] = false;
    return player.x > x0 + 50;
  });
  check('Mara joins after 3 cooked meat', () => {
    player.onRaft = null; player.x = 1750; player.y = 1720;
    world.mara.x = 1750; world.mara.y = 1750;
    player.inv.cooked = 3;
    maraDialog();
    const btn = document.querySelector('#dlgBtns button.primary');
    if (btn) btn.click();
    return world.mara.state === 'joined';
  });
  check('quest 1 completes with 10 wood', () => {
    player.inv.wood = 10;
    maraDialog();
    const btn = document.querySelector('#dlgBtns button.primary');
    if (btn) btn.click();
    return world.questsDone === 1 && player.inv.sailcloth === 1;
  });
  check('wolf spawns at night and can be killed', () => {
    world.time = CONFIG.dayLength * 0.8;
    stepGame(0.1);
    if (world.wolves.length === 0) return false;
    const w = world.wolves[0];
    player.x = w.x - 20; player.y = w.y;
    player.angle = 0; player.tools.spear = true;
    w.hp = 5; attack();
    return world.wolves.length === 0 || w.hp <= 0;
  });
  check('win by building the escape ship', () => {
    player.x = DOCKS.home.x; player.y = DOCKS.home.y;
    player.inv.metal = 10; player.inv.wood = 20; player.inv.sailcloth = 1;
    const ok = craft('ship');
    return ok && screen === 'win' && world.shipBuilt;
  });
  check('death and restart work', () => {
    startGame();
    player.hp = 1; player.hunger = 0;
    stepGame(1.0);
    return screen === 'dead' || player.dead;
  });
  const passed = results.filter((r) => r[1]).length;
  window.__selftest = { passed, total: results.length, results };
  document.title = 'SELFTEST ' + passed + '/' + results.length;
  const failed = results.filter((r) => !r[1]).map((r) => r[0]);
  console.log('SELFTEST ' + passed + '/' + results.length + (failed.length ? ' FAILED: ' + failed.join('; ') : ' ALL PASS'));
}

/* ---------- debug API for the playtest harness ---------- */
window.__game = {
  get screen() { return screen; },
  get world() { return world; },
  get player() { return player; },
  get cam() { return cam; },
  get now() { return now; },
  debug: {
    start: startGame, step: stepGame, craft, attack,
    give(item, n) { addInv(player, item, n); renderInv(); },
    teleport(x, y) { player.x = x; player.y = y; player.onRaft = null; },
    setTime(t) { world.time = t; },
    setDay(d) { world.day = d; },
    spawnWolf() { spawnWolfNear(player); },
    enterCave, exitCave, maraDialog, stageShot,
    selftest: runSelfTest,
  },
};

if (SELFTEST) {
  window.addEventListener('load', () => setTimeout(runSelfTest, 300));
} else if (SHOT) {
  window.addEventListener('load', () => setTimeout(startGame, 200));
}
renderQuests(); renderInv();
requestAnimationFrame(frame);
