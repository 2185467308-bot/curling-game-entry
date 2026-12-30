// Button & Broom — all drawing. The sheet is seen from above: hack on
// the left, house on the right, scoreboard down the right-hand side so
// the end, the hammer and the score are always on screen.

import { SHEET, houseDist } from './physics.js';

export const W = 1280, H = 800;
export const TEAM = {
  red: { name: 'YOU', main: '#d63a2f', dark: '#8f1f16', light: '#ff8a7a' },
  blue: { name: 'RIVAL', main: '#1f6fd6', dark: '#123f7d', light: '#7ab5ff' },
};

// Deterministic pebble speckle so the ice looks pebbled, not flat.
const pebbles = [];
{
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 900; i++) {
    pebbles.push({
      x: SHEET.left + rnd() * (SHEET.right - SHEET.left),
      y: SHEET.top + rnd() * (SHEET.bottom - SHEET.top),
      r: 0.8 + rnd() * 1.8, a: 0.05 + rnd() * 0.13,
    });
  }
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function drawScene(ctx, g, time) {
  // Arena backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#10233a'); bg.addColorStop(1, '#081422');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let i = 0; i < 7; i++) ctx.fillRect(0, 18 + i * 6, W, 1);

  drawSheet(ctx, g, time);
  drawTrails(ctx, g);
  drawAim(ctx, g, time);
  for (const s of g.stones) if (!s.removed) drawStone(ctx, s, g);
  drawSweeper(ctx, g, time);
  drawPanel(ctx, g);
  drawBanner(ctx, g);
  if (g.screen === 'title') drawTitle(ctx, g, time);
  if (g.screen === 'help') drawHelp(ctx, g);
  if (g.screen === 'matchEnd') drawMatchEnd(ctx, g);
}

function drawSheet(ctx, g, time) {
  const { left, right, top, bottom } = SHEET;
  // Boards and ice.
  ctx.fillStyle = '#274b6d';
  rr(ctx, left - 16, top - 16, right - left + 32, bottom - top + 32, 18); ctx.fill();
  const ice = ctx.createLinearGradient(left, top, right, bottom);
  ice.addColorStop(0, '#dceefb'); ice.addColorStop(0.55, '#cfe7f8'); ice.addColorStop(1, '#e6f3fd');
  ctx.fillStyle = ice;
  rr(ctx, left, top, right - left, bottom - top, 10); ctx.fill();
  ctx.save();
  rr(ctx, left, top, right - left, bottom - top, 10); ctx.clip();
  for (const p of pebbles) {
    ctx.fillStyle = `rgba(90,140,190,${p.a})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  // Faint skate/slide sheen down the middle.
  const sheen = ctx.createLinearGradient(0, top, 0, bottom);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen; ctx.fillRect(left, top, right - left, bottom - top);

  // House rings: blue, white, red, white button.
  const rings = [
    [SHEET.houseR, '#2b6cb8'], [SHEET.houseR * 0.68, '#f4f9fd'],
    [SHEET.houseR * 0.4, '#c93b31'], [SHEET.houseR * 0.14, '#f4f9fd'],
  ];
  for (const [r, c] of rings) {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.houseY, r, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,50,90,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.houseY, SHEET.houseR, 0, 7); ctx.stroke();

  // Lines: centre, tee, hog (red), back.
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(43,108,184,0.55)';
  line(ctx, left + 8, SHEET.centerY, right - 8, SHEET.centerY);
  line(ctx, SHEET.houseX, top + 8, SHEET.houseX, bottom - 8);
  ctx.strokeStyle = 'rgba(201,59,49,0.85)'; ctx.lineWidth = 7;
  line(ctx, SHEET.hogX, top + 4, SHEET.hogX, bottom - 4);
  ctx.strokeStyle = 'rgba(43,108,184,0.7)'; ctx.lineWidth = 4;
  line(ctx, SHEET.backX, top + 4, SHEET.backX, bottom - 4);
  ctx.fillStyle = 'rgba(20,50,90,0.65)';
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOG LINE', SHEET.hogX, top + 26);
  ctx.fillText('BACK LINE', SHEET.backX - 42, bottom - 14);
  ctx.fillText('THE HOUSE', SHEET.houseX, top + 26);

  // The hack: two footholds the thrower pushes from.
  ctx.fillStyle = '#33506e';
  rr(ctx, SHEET.hackX - 26, SHEET.centerY - 34, 14, 26, 4); ctx.fill();
  rr(ctx, SHEET.hackX - 26, SHEET.centerY + 8, 14, 26, 4); ctx.fill();
  ctx.fillStyle = 'rgba(20,50,90,0.65)';
  ctx.fillText('HACK', SHEET.hackX - 18, SHEET.centerY + 66);
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

// Brush trails: pale swept streaks left where the brooms worked. They
// fade slowly, so a well-swept draw writes its story on the ice.
function drawTrails(ctx, g) {
  ctx.save();
  rr(ctx, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 10);
  ctx.clip();
  for (const t of g.trails) {
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * t.alpha})`;
    ctx.lineWidth = 13; ctx.lineCap = 'round';
    line(ctx, t.x1, t.y1, t.x2, t.y2);
    ctx.strokeStyle = `rgba(140,190,235,${0.35 * t.alpha})`;
    ctx.lineWidth = 4;
    line(ctx, t.x1, t.y1 - 5, t.x2, t.y2 - 5);
    line(ctx, t.x1, t.y1 + 5, t.x2, t.y2 + 5);
  }
  ctx.restore();
}

function drawAim(ctx, g, time) {
  if (g.screen !== 'play' || g.phase !== 'aim') return;
  const { angle, spin } = g.aim;
  const x0 = SHEET.hackX, y0 = SHEET.centerY;
  // Predicted path with curl, dotted — a guide, not a guarantee: the
  // dots stop at the hog line so weight stays a judgement call.
  ctx.fillStyle = g.turn === 'red' ? 'rgba(214,58,47,0.75)' : 'rgba(31,111,214,0.75)';
  let x = x0, y = y0, vx = Math.cos(angle) * 470, vy = Math.sin(angle) * 470;
  for (let i = 0; i < 90; i++) {
    const sp = Math.hypot(vx, vy); if (sp < 30) break;
    const bite = 1 - Math.min(1, sp / 520);
    const lat = spin * 30 * bite;
    vx += (-vx / sp * 148 - vy / sp * lat) * 0.045;
    vy += (-vy / sp * 148 + vx / sp * lat) * 0.045;
    x += vx * 0.045; y += vy * 0.045;
    if (x > SHEET.hogX + 30) break;
    if (i % 3 === 0) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); }
  }
  // The stone waiting in the hack, handle turned to show the spin.
  drawStoneShape(ctx, x0, y0, g.turn, spin * 0.7, 1 + Math.sin(time * 4) * 0.03);
  drawPower(ctx, g);
}

function drawPower(ctx, g) {
  const x = 300, y = 716, w = 460, h = 26;
  ctx.fillStyle = 'rgba(8,20,34,0.82)';
  rr(ctx, x - 14, y - 34, w + 28, 84, 12); ctx.fill();
  ctx.fillStyle = '#dbeafe'; ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(g.turn === 'red' ? 'POWER — hold SPACE / mouse, release to throw' : 'RIVAL IS THROWING…', x, y - 12);
  ctx.fillStyle = '#1e3a56'; rr(ctx, x, y, w, h, 8); ctx.fill();
  // House-weight zone: the band that stops a draw in the rings.
  ctx.fillStyle = 'rgba(74,222,128,0.55)';
  ctx.fillRect(x + w * 0.52, y + 2, w * 0.17, h - 4);
  ctx.fillStyle = '#bbf7d0'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOUSE WEIGHT', x + w * 0.605, y + h + 16);
  ctx.fillText('TAKEOUT', x + w * 0.88, y + h + 16);
  const p = g.aim.power;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#38bdf8'); grad.addColorStop(0.6, '#4ade80'); grad.addColorStop(1, '#f87171');
  ctx.fillStyle = grad;
  if (p > 0.01) { rr(ctx, x, y, w * p, h, 8); ctx.fill(); }
  // Spin gauge.
  const sx = 830;
  ctx.fillStyle = '#dbeafe'; ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('SPIN  Q / E', sx, y - 12);
  ctx.fillStyle = '#1e3a56'; rr(ctx, sx, y, 150, h, 8); ctx.fill();
  ctx.fillStyle = '#facc15';
  const cx = sx + 75 + g.aim.spin * 34;
  rr(ctx, cx - 7, y + 3, 14, h - 6, 5); ctx.fill();
  ctx.fillStyle = '#93c5fd'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('◀ left', sx + 30, y + h + 16);
  ctx.fillText('right ▶', sx + 120, y + h + 16);
}

function drawStone(ctx, s, g) {
  const counting = g.countingIds && g.countingIds.has(s.id);
  if (counting) {
    ctx.strokeStyle = 'rgba(250,204,21,0.95)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR + 7, 0, 7); ctx.stroke();
  }
  drawStoneShape(ctx, s.x, s.y, s.team, s.angle, 1);
}

function drawStoneShape(ctx, x, y, team, angle, scale) {
  const r = SHEET.stoneR * scale, c = TEAM[team];
  ctx.fillStyle = 'rgba(15,40,70,0.30)';
  ctx.beginPath(); ctx.ellipse(x + 4, y + 6, r, r * 0.92, 0, 0, 7); ctx.fill();
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r);
  body.addColorStop(0, '#9fb2c4'); body.addColorStop(0.7, '#5d7186'); body.addColorStop(1, '#3c4c5e');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(20,35,55,0.6)'; ctx.lineWidth = 2; ctx.stroke();
  // Running band + coloured handle, turned by the stone's rotation.
  ctx.strokeStyle = 'rgba(230,240,250,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, 7); ctx.stroke();
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = c.main;
  rr(ctx, -r * 0.62, -r * 0.30, r * 1.24, r * 0.6, r * 0.3); ctx.fill();
  ctx.fillStyle = c.light;
  rr(ctx, -r * 0.62, -r * 0.30, r * 1.24, r * 0.22, r * 0.11); ctx.fill();
  ctx.fillStyle = c.dark;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, 7); ctx.fill();
  ctx.restore();
}

// The broom working in front of a swept stone.
function drawSweeper(ctx, g, time) {
  const s = g.sweepStone;
  if (!s || s.removed || !s.moving || g.sweep <= 0.02) return;
  const sp = Math.hypot(s.vx, s.vy) || 1;
  const ux = s.vx / sp, uy = s.vy / sp;
  const wig = Math.sin(time * 26) * 16 * g.sweep;
  const bx = s.x + ux * 34 - uy * wig, by = s.y + uy * 34 + ux * wig;
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  line(ctx, bx, by, bx + ux * 44 - uy * 10, by + uy * 44 + ux * 10);
  ctx.fillStyle = '#f59e0b';
  ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(uy, ux));
  rr(ctx, -8, -22, 16, 44, 6); ctx.fill();
  ctx.fillStyle = '#fbbf24';
  for (let i = -18; i <= 18; i += 6) ctx.fillRect(-8, i, 16, 3);
  ctx.restore();
  ctx.fillStyle = '#b45309'; ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SWEEP!', bx, by - 34);
}

function drawPanel(ctx, g) {
  const x = 1032, w = 224;
  ctx.fillStyle = 'rgba(8,20,34,0.88)';
  rr(ctx, x, 108, w, 560, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(147,197,253,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc'; ctx.font = '800 25px Georgia, serif';
  ctx.fillText('BUTTON', x + w / 2, 146);
  ctx.fillText('& BROOM', x + w / 2, 174);
  ctx.fillStyle = '#93c5fd'; ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`END ${Math.min(g.end, g.endsTotal)} of ${g.endsTotal}`, x + w / 2, 206);
  // Hammer: who throws the last stone of the end.
  ctx.fillStyle = 'rgba(250,204,21,0.16)';
  rr(ctx, x + 18, 220, w - 36, 44, 10); ctx.fill();
  ctx.fillStyle = '#fde68a'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(`🔨 HAMMER: ${TEAM[g.hammer].name}`, x + w / 2, 248);
  // Score.
  for (const [i, team] of ['red', 'blue'].entries()) {
    const y = 292 + i * 86, c = TEAM[team];
    ctx.fillStyle = g.turn === team && g.screen === 'play' ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.05)';
    rr(ctx, x + 18, y - 34, w - 36, 76, 12); ctx.fill();
    ctx.fillStyle = c.main;
    ctx.beginPath(); ctx.arc(x + 48, y + 4, 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = '800 20px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(c.name, x + 74, y - 2);
    ctx.font = '900 40px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(String(g.score[team]), x + w - 34, y + 16);
    // Stones still to throw this end, as pips.
    const left = g.stonesPer - g.thrown[team];
    for (let k = 0; k < g.stonesPer; k++) {
      ctx.fillStyle = k < left ? c.light : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(x + 80 + k * 20, y + 26, 6.5, 0, 7); ctx.fill();
    }
    ctx.textAlign = 'center';
  }
  // Per-end score line.
  ctx.fillStyle = '#93c5fd'; ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('ENDS  ' + Array.from({ length: g.endsTotal }, (_, i) => i + 1).join('   '), x + w / 2, 492);
  for (const [i, team] of ['red', 'blue'].entries()) {
    ctx.fillStyle = TEAM[team].light; ctx.font = '800 17px system-ui, sans-serif';
    const cells = Array.from({ length: g.endsTotal }, (_, e) =>
      g.endScores[e] ? String(g.endScores[e][team]) : '·');
    ctx.fillText(`${team === 'red' ? 'YOU ' : 'RIV '} ${cells.join('   ')}`, x + w / 2, 518 + i * 26);
  }
  ctx.fillStyle = '#cbd5e1'; ctx.font = '600 14.5px system-ui, sans-serif';
  const lines = g.screen === 'play'
    ? ['Mouse aims · hold to charge', 'Q / E spin · release throws', 'Wiggle mouse to SWEEP', 'H help · M sound · R restart']
    : ['A curling duel in', `${g.endsTotal} ends, ${g.stonesPer} stones each.`, '', 'H help · M sound'];
  lines.forEach((t, i) => ctx.fillText(t, x + w / 2, 592 + i * 22));
}

function drawBanner(ctx, g) {
  if (!g.banner) return;
  ctx.fillStyle = 'rgba(8,20,34,0.88)';
  rr(ctx, 196, 34, 640, 62, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(250,204,21,0.6)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fef9c3'; ctx.font = '800 27px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(g.banner, 516, 74);
  if (g.call) {
    ctx.fillStyle = '#bfdbfe'; ctx.font = 'italic 700 19px Georgia, serif';
    ctx.fillText(`“${g.call}”`, 516, 122);
  }
}

export function button(ctx, b, hover) {
  ctx.fillStyle = hover ? '#2563eb' : '#1d4ed8';
  rr(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(191,219,254,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '800 21px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 7);
}

function overlay(ctx, w, h) {
  const x = (1006 - w) / 2 + 30, y = (H - h) / 2;
  ctx.fillStyle = 'rgba(6,16,28,0.90)';
  rr(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(147,197,253,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  return { x, y };
}

function drawTitle(ctx, g, time) {
  const { x, y } = overlay(ctx, 620, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc'; ctx.font = '900 58px Georgia, serif';
  ctx.fillText('BUTTON & BROOM', x + 310, y + 84);
  ctx.fillStyle = '#fde68a'; ctx.font = 'italic 700 22px Georgia, serif';
  ctx.fillText('a curling duel on pebbled ice', x + 310, y + 122);
  ctx.fillStyle = '#dbeafe'; ctx.font = '600 19px system-ui, sans-serif';
  const lines = [
    'Draw to the button, guard your shot stone,',
    'or peel the rival out of the house.',
    'Closest stone scores — one point per counter.',
    'The hammer (last stone) passes to whoever',
    'did not score. Four ends decide it.',
  ];
  lines.forEach((t, i) => ctx.fillText(t, x + 310, y + 168 + i * 28));
  for (const b of g.buttons) button(ctx, b, g.hover === b.id);
  ctx.fillStyle = '#93c5fd'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`Rival: ${g.levelLabel} — press 1 / 2 / 3 to change`, x + 310, y + 448);
}

function drawHelp(ctx, g) {
  const { x, y } = overlay(ctx, 660, 520);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc'; ctx.font = '900 36px Georgia, serif';
  ctx.fillText('How to curl', x + 44, y + 62);
  ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#dbeafe';
  const lines = [
    '🎯  AIM — move the mouse; ← → nudge the line.',
    '💪  WEIGHT — hold SPACE or mouse to charge, release to throw.',
    '      Green band = house weight. Red end = takeout weight.',
    '🌀  SPIN — Q / E turn the handle; the stone curls that way,',
    '      more as it slows. Start wide and let it bend in.',
    '🧹  SWEEP — while your stone slides, wiggle the mouse fast.',
    '      Sweeping melts the pebble: the stone runs longer',
    '      and straighter. You cannot sweep the rival’s stone.',
    '🚫  A stone that stops short of the hog line, leaves the',
    '      sheet, or crosses the back line is removed.',
    '🏆  Only the closest team scores, a point per stone nearer',
    '      than the rival’s best. Blank end: hammer stays put.',
    '',
    'H or Esc closes this. M sound · R restart match.',
  ];
  lines.forEach((t, i) => ctx.fillText(t, x + 44, y + 108 + i * 30));
}

function drawMatchEnd(ctx, g) {
  const { x, y } = overlay(ctx, 600, 470);
  ctx.textAlign = 'center';
  const won = g.score.red > g.score.blue, tied = g.score.red === g.score.blue;
  ctx.fillStyle = '#f8fafc'; ctx.font = '900 40px Georgia, serif';
  ctx.fillText(tied ? 'A DRAWN MATCH' : won ? 'YOU WIN THE BONSPIEL!' : 'THE RIVAL TAKES IT', x + 300, y + 76);
  ctx.fillStyle = '#fde68a'; ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`YOU ${g.score.red} — ${g.score.blue} RIVAL`, x + 300, y + 122);
  ctx.font = '700 20px system-ui, sans-serif'; ctx.fillStyle = '#dbeafe';
  ctx.fillText('END    ' + g.endScores.map((_, i) => i + 1).join('    '), x + 300, y + 176);
  for (const [i, team] of ['red', 'blue'].entries()) {
    ctx.fillStyle = TEAM[team].light;
    ctx.fillText(`${TEAM[team].name.padEnd(6)} ${g.endScores.map((e) => e[team]).join('    ')}`, x + 300, y + 212 + i * 34);
  }
  ctx.fillStyle = '#cbd5e1'; ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(won ? 'The button was yours. Fancy another four ends?' :
    tied ? 'Honours even — the hammer decides nothing today.' :
      'The ice was tricky. Sweep harder next time.', x + 300, y + 312);
  for (const b of g.buttons) button(ctx, b, g.hover === b.id);
}
