'use strict';
/* Tidebound Isles — config and utilities. Single shared scope: loaded first. */

const CONFIG = {
  worldW: 3600, worldH: 2400,
  dayLength: 90,           // seconds per full day
  dayFrac: 0.55, duskFrac: 0.11, // rest is night
  playerSpeed: 165, sprintMul: 1.55, swimSpeed: 62, raftSpeed: 150, raftSailSpeed: 250,
  playerRadius: 15,
  maxHp: 100, maxHunger: 100, maxStam: 100,
  hungerDay: 0.55, hungerNight: 0.85, // per second
  starveDps: 2,
  sprintDrain: 14, sprintRegen: 11, swimDrain: 9,
  gatherTime: 0.9,
  wolfHp: 30, wolfDmg: 7, wolfSpeed: 118,
  batHp: 18, batDmg: 5, batSpeed: 95,
  sharkHp: 50, sharkDmg: 10, sharkSpeed: 135,
  rabbitHp: 8,
  spearDmg: 20, fistDmg: 8, maraDmg: 12,
  attackRange: 62, attackArc: 1.1, attackCd: 0.45,
  raftHp: 60,
  torchFuel: 150,          // seconds of light per torch
  trapCatchMin: 35, trapCatchMax: 80,
  scorePerDay: 10, scoreWolf: 15, scoreBat: 20, scoreShark: 30, scoreQuest: 25, scoreShip: 1000,
  wolfNightBase: 2,        // +1 per 2 days
  nodeRespawn: 45,
};

const ITEMS = {
  wood:   { name: 'Wood',   icon: '🪵' },
  stone:  { name: 'Stone',  icon: '🪨' },
  vine:   { name: 'Vine',   icon: '🌿' },
  resin:  { name: 'Resin',  icon: '💧' },
  berry:  { name: 'Berry',  icon: '🫐' },
  meat:   { name: 'Raw meat', icon: '🥩' },
  cooked: { name: 'Cooked meat', icon: '🍖' },
  ore:    { name: 'Iron ore', icon: '⛏️' },
  metal:  { name: 'Metal',  icon: '🔩' },
  crystal:{ name: 'Sun crystal', icon: '💎' },
  sailcloth: { name: 'Sailcloth', icon: '⛵' },
};
// Item icons are plain text glyphs in the HUD chips only; the world itself is drawn, never emoji art.

const RECIPES = [
  { id: 'axe',    name: 'Stone axe',   cost: { wood: 2, stone: 1 }, desc: 'Gather wood twice as fast.', needs: 'wood' },
  { id: 'spear',  name: 'Spear',       cost: { wood: 2, stone: 1 }, desc: 'A real weapon: 20 damage.', needs: 'wood' },
  { id: 'pickaxe',name: 'Pickaxe',     cost: { wood: 3, stone: 2 }, desc: 'Mine iron ore in the cave.', needs: 'stone' },
  { id: 'torch',  name: 'Torch',       cost: { wood: 1, resin: 1 }, desc: 'Light for the cave. Burns 150 s.', needs: 'resin' },
  { id: 'campfire', name: 'Campfire',  cost: { wood: 5, stone: 3 }, desc: 'Cook meat, light, sleep here.', needs: 'wood' },
  { id: 'snare',  name: 'Snare trap',  cost: { vine: 2, wood: 1 }, desc: 'Catches rabbits on Green Isle.', needs: 'vine' },
  { id: 'raft',   name: 'Raft',        cost: { wood: 12, vine: 4 }, desc: 'Sail between the isles.', needs: 'wood' },
  { id: 'sail',   name: 'Sail',        cost: { sailcloth: 1, vine: 4 }, desc: 'Raft goes much faster.', needs: 'sailcloth' },
  { id: 'forge',  name: 'Forge',       cost: { stone: 8, ore: 4 }, desc: 'Smelt ore into metal here.', needs: 'ore' },
];

const SHIP_COST = { metal: 10, wood: 20, sailcloth: 1 };

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function dist(ax, ay, bx, by) { return Math.sqrt(dist2(ax, ay, bx, by)); }
function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 974634781) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
