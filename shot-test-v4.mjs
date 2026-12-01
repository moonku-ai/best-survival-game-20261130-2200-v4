// Playwright live test + screenshots for Tidebound Isles (v4).
// Usage: node shot-test-v4.mjs
import { chromium } from '/home/hatch/workspace/makefun/playtest/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';

const REPO = '/home/hatch/workspace/makefun/best-survival-game-20261130-2200-v4';
const PORT = 8902;
const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: REPO, stdio: 'pipe' });
await new Promise((r) => setTimeout(r, 1500));

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

// 1. In-browser self-test (15 checks through the real game code).
await page.goto(`http://localhost:${PORT}/index.html?selftest=1&seed=7`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const selftest = await page.evaluate(() => window.__selftest || null);
console.log('selftest:', JSON.stringify(selftest));
console.log('selftest errors:', JSON.stringify(errors));

// 2. Live play: title -> Enter -> move -> gather a tree -> craft -> pause -> resume.
await page.goto(`http://localhost:${PORT}/index.html?seed=7`, { waitUntil: 'load' });
await page.waitForTimeout(800);
const before = await page.evaluate(() => ({ screen: window.__game.screen }));
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await page.keyboard.down('KeyD');
await page.waitForTimeout(1200);
await page.keyboard.up('KeyD');
const moved = await page.evaluate(() => ({ screen: window.__game.screen, x: Math.round(window.__game.player.x), hp: window.__game.player.hp }));
console.log('live before:', JSON.stringify(before), 'after move:', JSON.stringify(moved));
// gather: teleport next to a tree and hold E
const gather = await page.evaluate(() => {
  const g = window.__game;
  const t = g.world.nodes.find((n) => n.type === 'tree');
  g.debug.teleport(t.x, t.y + 12);
  g.debug.give('wood', 0);
  return { tree: { x: Math.round(t.x), y: Math.round(t.y) } };
});
await page.keyboard.down('KeyE');
await page.waitForTimeout(3500);
await page.keyboard.up('KeyE');
const afterGather = await page.evaluate(() => ({ wood: window.__game.player.inv.wood }));
console.log('gather at:', JSON.stringify(gather), 'wood after hold-E:', JSON.stringify(afterGather));
// craft axe via the craft menu button
await page.keyboard.press('KeyQ');
await page.waitForTimeout(300);
const craftMenu = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#recipeList button[data-recipe]')].map((b) => b.getAttribute('data-recipe'));
  return btns;
});
console.log('craft menu recipes visible:', JSON.stringify(craftMenu));
await page.keyboard.press('KeyQ');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const paused = await page.evaluate(() => window.__game.screen);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const resumed = await page.evaluate(() => window.__game.screen);
console.log('pause/resume:', paused, '->', resumed);
console.log('live errors:', JSON.stringify(errors));

// 3. Screenshots: 4 staged shots, real renders of the game's own code.
const shots = [
  { name: '1-raft-sail.jpg', query: '?shot=raft&seed=7' },
  { name: '2-cave-torch.jpg', query: '?shot=cave&seed=7' },
  { name: '3-mara-quest.jpg', query: '?shot=mara&seed=7' },
  { name: '4-night-wolves.jpg', query: '?shot=night&seed=7' },
];
mkdirSync(`${REPO}/screenshots`, { recursive: true });
for (const s of shots) {
  await page.goto(`http://localhost:${PORT}/index.html${s.query}`, { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  const state = await page.evaluate(() => ({
    screen: window.__game.screen,
    x: Math.round(window.__game.player.x), y: Math.round(window.__game.player.y),
    inCave: window.__game.player.inCave, onRaft: !!window.__game.player.onRaft,
    wolves: window.__game.world.wolves.length,
  }));
  await page.screenshot({ path: `${REPO}/screenshots/${s.name}`, type: 'jpeg', quality: 82 });
  const sz = statSync(`${REPO}/screenshots/${s.name}`).size;
  console.log('shot', s.name, JSON.stringify(state), 'bytes:', sz, sz > 262144 ? 'OVER 256KiB!' : 'ok');
}
console.log('final errors:', JSON.stringify(errors));
await browser.close();
server.kill();
process.exit(errors.length || (selftest && selftest.passed < selftest.total) ? 1 : 0);
