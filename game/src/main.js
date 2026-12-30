// Button & Broom — game state, input and the frame loop.
//
// A match is four ends, six stones a side per end. The team without
// the hammer throws first; teams alternate; the closest stone to the
// button scores. The player aims with the mouse, charges weight by
// holding, sets handle spin with Q/E, and sweeps by wiggling the mouse
// while the stone runs. The rival skip (ai.js) does the same on its
// turn, errors and all.

import { SHEET, makeStone, stepStones, anyMoving, scoreEnd, houseDist } from './physics.js';
import { planShot, aiSweep, LEVELS } from './ai.js';
import { drawScene, W, H } from './render.js';
import * as sfx from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const g = {
  screen: 'title', phase: 'aim', stones: [], trails: [],
  end: 1, endsTotal: 4, stonesPer: 6,
  score: { red: 0, blue: 0 }, endScores: [],
  thrown: { red: 0, blue: 0 }, hammer: 'red', turn: 'blue',
  aim: { angle: 0, power: 0, spin: 0.8, charging: false, dir: 1 },
  sweep: 0, sweepStone: null, thrownStone: null,
  banner: '', call: '', bannerUntil: 0, phaseUntil: 0,
  level: 'league', levelLabel: LEVELS.league.label,
  buttons: [], hover: null, countingIds: null, aiPlan: null,
  mouse: { x: 700, y: 400 }, lastMouse: { x: 700, y: 400 }, sweepEnergy: 0,
};

function say(text) { status.textContent = text; }
function banner(text, call = '', seconds = 2.6) {
  g.banner = text; g.call = call;
  g.bannerUntil = performance.now() / 1000 + seconds;
}

function setButtons() {
  if (g.screen === 'title') {
    g.buttons = [
      { id: 'play', label: '▶  PLAY THE MATCH', x: 356, y: 486, w: 300, h: 54 },
      { id: 'help', label: 'HOW TO CURL', x: 356, y: 550, w: 300, h: 48 },
    ];
  } else if (g.screen === 'matchEnd') {
    g.buttons = [
      { id: 'again', label: '↻  PLAY AGAIN', x: 356, y: 512, w: 300, h: 56 },
      { id: 'title', label: 'TITLE SCREEN', x: 356, y: 582, w: 300, h: 50 },
    ];
  } else g.buttons = [];
}

function newMatch() {
  g.score = { red: 0, blue: 0 };
  g.endScores = [];
  g.end = 1;
  g.hammer = Math.random() < 0.5 ? 'red' : 'blue';
  g.screen = 'play';
  startEnd();
  banner(`END 1 — ${g.hammer === 'red' ? 'YOU HAVE' : 'RIVAL HAS'} THE HAMMER 🔨`,
    g.hammer === 'red' ? 'Last stone is yours. Use it well.' : 'Rival throws last this end.');
  say('Match started. End 1.');
}

function startEnd() {
  g.stones = [];
  g.trails = [];
  g.thrown = { red: 0, blue: 0 };
  g.countingIds = null;
  g.turn = g.hammer === 'red' ? 'blue' : 'red'; // non-hammer leads off
  beginTurn();
}

function beginTurn() {
  g.aim = { angle: 0, power: 0, spin: g.turn === 'red' ? 0.8 : -0.8, charging: false, dir: 1 };
  g.sweep = 0; g.sweepStone = null; g.thrownStone = null;
  if (g.turn === 'blue') {
    g.phase = 'aiAim';
    g.aiPlan = planShot(g.stones, LEVELS[g.level], g.stonesPer - g.thrown.blue);
    g.aim.angle = g.aiPlan.angle;
    g.aim.spin = g.aiPlan.spin;
    g.aim.power = Math.min(1, Math.max(0, (g.aiPlan.speed - 300) / 360));
    g.phaseUntil = performance.now() / 1000 + 1.25;
    banner('RIVAL TO THROW', g.aiPlan.call, 1.6);
  } else {
    g.phase = 'aim';
    banner(g.thrown.red === g.stonesPer - 1 && g.hammer === 'red'
      ? 'HAMMER TIME — YOUR LAST STONE 🔨' : 'YOUR THROW',
      readHouse(), 2.4);
  }
}

// The skip's read, shown before each player throw: who is counting,
// and what the sensible calls are. Learning to read this is the game.
function readHouse() {
  const live = g.stones.filter((s) => !s.removed);
  const best = (team) => Math.min(...live.filter((s) => s.team === team).map(houseDist), Infinity);
  const mine = best('red'), theirs = best('blue');
  if (mine === Infinity && theirs === Infinity) return 'House is empty — draw to the button.';
  if (theirs < mine) return 'Rival is counting — takeout, or draw around and beat it.';
  return 'You are counting — guard it, or draw a second counter.';
}

function throwStone(team, angle, speed, spin) {
  const s = makeStone(team, SHEET.hackX, SHEET.centerY);
  s.vx = Math.cos(angle) * speed;
  s.vy = Math.sin(angle) * speed;
  s.spin = spin;
  s.moving = true;
  g.stones.push(s);
  g.thrown[team]++;
  g.thrownStone = s;
  g.sweepStone = s;
  g.phase = 'sliding';
  g.sweepEnergy = 0;
  sfx.ensureAudio();
  sfx.release();
}

function finishThrow() {
  const s = g.thrownStone;
  // Hog-line rule: a stone that never reaches the hog line and touches
  // nothing is removed, however pretty the delivery looked.
  if (s && !s.removed && !s.touched && s.x < SHEET.hogX) {
    s.removed = true;
    banner('HOGGED! TOO LIGHT 🚫', 'It never crossed the hog line.', 2.2);
  }
  g.sweep = 0; g.sweepStone = null;
  if (g.thrown.red >= g.stonesPer && g.thrown.blue >= g.stonesPer) {
    finishEnd();
    return;
  }
  g.turn = g.turn === 'red' ? 'blue' : 'red';
  g.phase = 'pause';
  g.phaseUntil = performance.now() / 1000 + 0.55;
}

function finishEnd() {
  const r = scoreEnd(g.stones, g.hammer);
  const line = { red: 0, blue: 0 };
  if (r.scorer) {
    line[r.scorer] = r.points;
    g.score[r.scorer] += r.points;
    g.countingIds = new Set(r.counting.map((s) => s.id));
  }
  g.endScores.push(line);
  g.hammer = r.nextHammer;
  g.phase = 'endSummary'; g.hammer = 'blue'; g.thrown = { red: 6, blue: 6 };
  g.phaseUntil = performance.now() / 1000 + 3.6;
  const text = !r.scorer ? `END ${g.end} BLANKED — HAMMER STAYS`
    : r.scorer === 'red' ? `END ${g.end}: YOU SCORE ${r.points}! 🎉`
      : `END ${g.end}: RIVAL SCORES ${r.points}`;
  banner(text, `Score: you ${g.score.red} — ${g.score.blue} rival. ` +
    (g.end >= g.endsTotal ? '' : `Hammer to ${g.hammer === 'red' ? 'you' : 'the rival'} next end.`), 3.6);
  sfx.chime(r.scorer === 'red');
  say(text);
}

function afterEndSummary() {
  if (g.end >= g.endsTotal) {
    g.screen = 'matchEnd';
    g.banner = ''; g.call = '';
    setButtons();
    say(`Match over. You ${g.score.red}, rival ${g.score.blue}.`);
  } else {
    g.end++;
    startEnd();
    banner(`END ${g.end} — ${g.hammer === 'red' ? 'YOU HAVE' : 'RIVAL HAS'} THE HAMMER 🔨`, '', 2.2);
  }
}

// ---- input ----------------------------------------------------------

function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const scale = Math.min(r.width / W, r.height / H);
  const ox = (r.width - W * scale) / 2, oy = (r.height - H * scale) / 2;
  return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
}

canvas.addEventListener('pointermove', (e) => {
  const p = toGame(e);
  const dx = p.x - g.mouse.x, dy = p.y - g.mouse.y;
  g.mouse = p;
  g.hover = (g.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) || {}).id || null;
  if (g.screen === 'play' && g.phase === 'aim' && g.turn === 'red' && !g.aim.charging) {
    g.aim.angle = Math.max(-0.24, Math.min(0.24,
      Math.atan2(p.y - SHEET.centerY, Math.max(60, p.x - SHEET.hackX))));
  }
  // Sweeping: fast mouse wiggle while your stone runs.
  if (g.phase === 'sliding' && g.thrownStone && g.thrownStone.team === 'red') {
    g.sweepEnergy = Math.min(1.4, g.sweepEnergy + Math.hypot(dx, dy) / 130);
  }
});

canvas.addEventListener('pointerdown', (e) => {
  sfx.ensureAudio();
  const p = toGame(e);
  const b = g.buttons.find((bb) => p.x >= bb.x && p.x <= bb.x + bb.w && p.y >= bb.y && p.y <= bb.y + bb.h);
  if (b) { pressButton(b.id); return; }
  if (g.screen === 'help') { g.screen = g.helpFrom || 'title'; setButtons(); return; }
  if (g.screen === 'play' && g.phase === 'aim' && g.turn === 'red') {
    g.aim.charging = true; g.aim.power = 0; g.aim.dir = 1;
  }
});

canvas.addEventListener('pointerup', () => releaseCharge());

function releaseCharge() {
  if (g.screen === 'play' && g.phase === 'aim' && g.turn === 'red' && g.aim.charging) {
    g.aim.charging = false;
    const speed = 300 + g.aim.power * 360;
    throwStone('red', g.aim.angle, speed, g.aim.spin);
  }
}

function pressButton(id) {
  if (id === 'play' || id === 'again') newMatch();
  else if (id === 'help') { g.helpFrom = 'title'; g.screen = 'help'; g.buttons = []; }
  else if (id === 'title') { g.screen = 'title'; stageTitle(); setButtons(); }
}

const keys = new Set();
addEventListener('keydown', (e) => {
  sfx.ensureAudio();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyM') sfx.setMuted(!sfx.isMuted());
  if (e.code === 'KeyH' || e.code === 'Escape') {
    if (g.screen === 'help') { g.screen = g.helpFrom || 'title'; setButtons(); }
    else { g.helpFrom = g.screen; g.screen = 'help'; g.buttons = []; }
  }
  if (e.code === 'KeyR' && g.screen !== 'title') newMatch();
  if (g.screen === 'title' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    g.level = ['club', 'league', 'bonspiel'][Number(e.code.slice(-1)) - 1];
    g.levelLabel = LEVELS[g.level].label;
  }
  if (e.code === 'Enter' && g.screen === 'title') newMatch();
  if (e.code === 'Enter' && g.screen === 'matchEnd') newMatch();
  if (g.screen === 'play' && g.phase === 'aim' && g.turn === 'red') {
    if (e.code === 'KeyQ') g.aim.spin = Math.max(-1.6, g.aim.spin - 0.4);
    if (e.code === 'KeyE') g.aim.spin = Math.min(1.6, g.aim.spin + 0.4);
    if (e.code === 'Space') { e.preventDefault(); g.aim.charging = true; g.aim.power = 0; g.aim.dir = 1; }
  }
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') releaseCharge();
});

// ---- update ---------------------------------------------------------

let lastSwish = 0;
function update(dt, now) {
  if (g.banner && now > g.bannerUntil) { g.banner = ''; g.call = ''; }
  for (const t of g.trails) t.alpha = Math.max(0.25, t.alpha - dt * 0.012);
  if (g.screen !== 'play') return;

  if (g.phase === 'aim' && g.turn === 'red') {
    if (keys.has('ArrowLeft')) g.aim.angle = Math.max(-0.24, g.aim.angle - dt * 0.12);
    if (keys.has('ArrowRight')) g.aim.angle = Math.min(0.24, g.aim.angle + dt * 0.12);
    if (g.aim.charging) {
      g.aim.power += g.aim.dir * dt / 1.35;
      if (g.aim.power >= 1) { g.aim.power = 1; g.aim.dir = -1; }
      if (g.aim.power <= 0) { g.aim.power = 0; g.aim.dir = 1; }
    }
  } else if (g.phase === 'aiAim' && now >= g.phaseUntil) {
    throwStone('blue', g.aiPlan.angle, g.aiPlan.speed, g.aiPlan.spin);
  } else if (g.phase === 'sliding') {
    // Sweep strength: player's wiggle energy, or the AI's own read.
    if (g.thrownStone && g.thrownStone.team === 'red') {
      g.sweepEnergy = Math.max(0, g.sweepEnergy - dt * 1.5);
      g.sweep = Math.min(1, g.sweepEnergy);
    } else {
      g.sweep = aiSweep(g.thrownStone);
    }
    const s = g.thrownStone;
    if (s && !s.removed && s.moving && g.sweep > 0.3) {
      const sp = Math.hypot(s.vx, s.vy) || 1;
      const fx = s.x + s.vx / sp * 30, fy = s.y + s.vy / sp * 30;
      const prev = g.trails[g.trails.length - 1];
      if (!prev || Math.hypot(fx - prev.x2, fy - prev.y2) > 14) {
        g.trails.push({ x1: prev && prev.fresh ? prev.x2 : fx, y1: prev && prev.fresh ? prev.y2 : fy, x2: fx, y2: fy, alpha: 1, fresh: true });
        if (g.trails.length > 260) g.trails.shift();
      }
      if (now - lastSwish > 0.28) { sfx.swish(); lastSwish = now; }
    } else if (g.trails.length) {
      g.trails[g.trails.length - 1].fresh = false;
    }
    const hits = stepStones(g.stones, dt, g.sweepStone, g.sweep);
    for (const h of hits) if (h.force > 24) sfx.clack(h.force);
    const fastest = Math.max(0, ...g.stones.filter((x) => !x.removed).map((x) => Math.hypot(x.vx, x.vy)));
    sfx.updateSlide(fastest, g.sweep);
    if (!anyMoving(g.stones)) { sfx.updateSlide(0, 0); finishThrow(); }
  } else if (g.phase === 'pause' && now >= g.phaseUntil) {
    beginTurn();
  } else if (g.phase === 'endSummary' && now >= g.phaseUntil) {
    afterEndSummary();
  }
}

// ---- staged scenes for screenshots (real game state, frozen) --------

function place(team, x, y, angle = 0.4) {
  const s = makeStone(team, x, y);
  s.angle = angle;
  g.stones.push(s);
  return s;
}
function trailArc(x1, y1, x2, y2, bend) {
  let px = x1, py = y1;
  for (let i = 1; i <= 26; i++) {
    const t = i / 26;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * bend;
    g.trails.push({ x1: px, y1: py, x2: x, y2: y, alpha: 0.55 + t * 0.45, fresh: false });
    px = x; py = y;
  }
}
function stageTitle() {
  g.stones = []; g.trails = [];
  g.end = 3; g.hammer = 'red'; g.turn = 'red';
  g.score = { red: 3, blue: 2 };
  g.endScores = [{ red: 2, blue: 0 }, { red: 1, blue: 2 }];
  g.thrown = { red: 4, blue: 4 };
  place('red', SHEET.houseX - 18, SHEET.houseY - 22, 0.5);
  place('blue', SHEET.houseX + 44, SHEET.houseY + 38, -0.4);
  place('red', SHEET.houseX + 66, SHEET.houseY - 58, 1.1);
  place('blue', SHEET.houseX - 150, SHEET.houseY + 66, 0.2);
  place('red', SHEET.houseX - 205, SHEET.houseY - 30, -0.9);
  trailArc(300, 452, SHEET.houseX - 40, SHEET.houseY - 18, -34);
}
function stageShot(name) {
  stageTitle();
  g.screen = 'play'; g.phase = 'aim'; g.turn = 'red';
  g.buttons = [];
  if (name === 'cover') {
    g.phase = 'sliding';
    const s = place('red', 560, 356, 0.8);
    s.vx = 300; s.vy = -18; s.moving = true; s.spin = 0.8;
    g.thrownStone = s; g.sweepStone = s; g.sweep = 1;
    g.thrown = { red: 5, blue: 4 };
    trailArc(150, 402, 545, 362, -26);
    banner('END 3 — SWEEP IT HOME! 🧹', 'Two reds counting. Bring this one to the button!', 9999);
  } else if (name === 'aim') {
    g.aim = { angle: -0.055, power: 0.60, spin: 0.8, charging: true, dir: 1 };
    banner('YOUR THROW — HAMMER IN HAND 🔨', 'Draw around the guard, finish on the button.', 9999);
  } else if (name === 'house') {
    g.phase = 'endSummary'; g.hammer = 'blue'; g.thrown = { red: 6, blue: 6 };
    g.countingIds = new Set(g.stones.filter((s) => s.team === 'red').slice(0, 2).map((s) => s.id));
    g.endScores = [{ red: 2, blue: 0 }, { red: 1, blue: 2 }, { red: 2, blue: 0 }];
    g.score = { red: 5, blue: 2 };
    banner('END 3: YOU SCORE 2! 🎉', 'Score: you 5 — 2 rival. Hammer to the rival next end.', 9999);
  } else if (name === 'end') {
    g.screen = 'matchEnd'; g.end = 4; g.thrown = { red: 6, blue: 6 };
    g.endScores = [{ red: 2, blue: 0 }, { red: 1, blue: 2 }, { red: 2, blue: 0 }, { red: 0, blue: 1 }];
    g.score = { red: 5, blue: 3 };
    g.banner = ''; g.call = '';
    setButtons();
  }
}

// ---- loop -----------------------------------------------------------

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
}
addEventListener('resize', resize);
resize();

if (shot) stageShot(shot);
else { stageTitle(); setButtons(); }

let prev = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - prev) / 1000);
  prev = nowMs;
  if (!shot) update(dt, nowMs / 1000);
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#081422';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  drawScene(ctx, g, nowMs / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
