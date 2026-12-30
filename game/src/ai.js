// Button & Broom — the opposing skip.
//
// The AI reads the house the way a skip does: if the player is counting
// with an exposed stone it calls a takeout; if its own stone is shot it
// guards or draws a second counter; with an empty house it draws to the
// button. Every call is then thrown with human error — aim wobble and
// weight error scaled by difficulty — and the AI sweeps its own draws
// when they look light, which is why its stones leave brush trails too.

import { SHEET, ICE, drawWeight, houseDist } from './physics.js';

export const LEVELS = {
  club: { label: 'Club night', aimErr: 0.016, weightErr: 0.045 },
  league: { label: 'League', aimErr: 0.009, weightErr: 0.026 },
  bonspiel: { label: 'Bonspiel final', aimErr: 0.0045, weightErr: 0.014 },
};

function gauss() {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Decide a shot. Returns { angle, speed, spin, call } where angle is the
// release direction from the hack and call is the skip's shouted plan,
// shown on screen so the player can learn to read the ice.
export function planShot(stones, level, stonesLeft) {
  const live = stones.filter((s) => !s.removed);
  const mine = live.filter((s) => s.team === 'blue');
  const theirs = live.filter((s) => s.team === 'red');
  const myBest = Math.min(...mine.map(houseDist), Infinity);
  const theirBest = Math.min(...theirs.map(houseDist), Infinity);
  const shotStone = theirs.find((s) => houseDist(s) === theirBest);
  const hack = { x: SHEET.hackX, y: SHEET.centerY };
  const draw = drawWeight();
  let target, speed, call;

  if (shotStone && theirBest < myBest && shotStone.x > SHEET.hogX + 60) {
    // Takeout: hit the counting stone full enough to roll it out, with
    // weight to spare so the shooter stays or rolls to cover.
    target = { x: shotStone.x - 6, y: shotStone.y };
    speed = draw * 1.34;
    call = stonesLeft <= 1 ? 'Peel it out — last stone!' : 'Takeout weight!';
  } else if (myBest < theirBest && myBest !== Infinity) {
    // Already counting: guard the shot stone or add a second counter.
    if (Math.random() < 0.55) {
      const guard = live.find((s) => s.team === 'blue' && houseDist(s) === myBest);
      target = { x: guard.x - 150, y: guard.y + (guard.y > SHEET.centerY ? -14 : 14) };
      speed = Math.sqrt(2 * ICE.friction * (target.x - hack.x)) * 1.01;
      call = 'Guard the shot stone.';
    } else {
      target = { x: SHEET.houseX - 26, y: SHEET.houseY + (Math.random() < 0.5 ? -44 : 44) };
      speed = draw * 0.995;
      call = 'Draw for two.';
    }
  } else if (theirs.length && theirBest === Infinity && Math.random() < 0.4) {
    // Player has a guard up: draw around it, wide, with curl.
    const side = Math.random() < 0.5 ? -1 : 1;
    target = { x: SHEET.houseX - 10, y: SHEET.houseY + side * 52 };
    speed = draw * 1.005;
    call = 'Come around the guard.';
  } else {
    target = { x: SHEET.houseX - 8, y: SHEET.houseY + gauss() * 18 };
    speed = draw * (stonesLeft === 1 ? 1.0 : 0.99);
    call = 'Draw to the button.';
  }

  // Spin toward the target line so the curl finishes the job, then add
  // the human part: wobble on line and weight.
  const spin = target.y > SHEET.centerY ? -0.8 : 0.8;
  const aimY = target.y - spin * 30; // start wide, let it curl back
  const angle = Math.atan2(aimY - hack.y, target.x - hack.x) + gauss() * level.aimErr;
  speed *= 1 + gauss() * level.weightErr;
  return { angle, speed, spin, call };
}

// While its stone slides, the AI sweeps when the stone looks light for
// the house and eases off when it is heavy — same read the player makes.
export function aiSweep(stone) {
  if (!stone || stone.removed || !stone.moving) return 0;
  const sp = Math.hypot(stone.vx, stone.vy);
  const stopX = stone.x + (sp * sp) / (2 * ICE.friction) * (stone.vx / (sp || 1));
  if (stopX < SHEET.houseX - 90) return 1;
  if (stopX < SHEET.houseX - 30) return 0.55;
  return 0;
}
