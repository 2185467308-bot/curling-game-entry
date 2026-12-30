// Button & Broom — stone physics.
//
// The sheet is measured in canvas pixels. A thrown stone loses speed to
// ice friction (a steady deceleration, so stopping distance grows with
// the square of release speed — the heart of curling "weight"), drifts
// sideways from its handle spin (the curl, which bites harder as the
// stone slows), and trades momentum with any stone it meets. Sweeping
// warms the ice in front of the stone: less friction, less curl, a
// longer and straighter run.

export const SHEET = {
  left: 56, right: 1006, top: 132, bottom: 668, // playable ice
  hackX: 128, centerY: 400,
  houseX: 862, houseY: 400, houseR: 118, // outer ring of the house
  hogX: 648, backX: 980, // hog line / back line
  stoneR: 17,
};

export const ICE = {
  friction: 148, // px/s^2 of deceleration on unswept ice
  sweptFriction: 116, // while the brooms are working
  curl: 30, // peak lateral acceleration at full spin, px/s^2
  sweptCurl: 0.35, // fraction of curl that survives sweeping
  restitution: 0.94, // stone-on-stone bounciness
  stopSpeed: 6, // below this a stone is at rest
};

// Release speed for a draw that stops on the button, from v^2 = 2*a*d.
export function drawWeight() {
  const d = SHEET.houseX - SHEET.hackX;
  return Math.sqrt(2 * ICE.friction * d);
}

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0, spin: 0, angle: 0,
    moving: false, removed: false, touched: false, id: Math.random(),
  };
}

export function speedOf(s) { return Math.hypot(s.vx, s.vy); }

// Advance every stone by dt seconds. `sweep` is 0..1 for the stone the
// player (or AI) is currently sweeping; it only helps a moving stone
// that has not yet reached the house. Returns collision events so the
// caller can play the clack at the right loudness.
export function stepStones(stones, dt, sweepStone, sweep) {
  const hits = [];
  // Sub-step so a fast takeout cannot tunnel through a resting stone.
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let n = 0; n < steps; n++) {
    for (const s of stones) {
      if (s.removed || !s.moving) continue;
      const sp = speedOf(s);
      if (sp <= ICE.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
      const swept = s === sweepStone && sweep > 0 && s.x < SHEET.houseX + 40;
      const fric = swept ? ICE.friction + (ICE.sweptFriction - ICE.friction) * sweep : ICE.friction;
      // Curl: perpendicular to travel, growing as the stone slows.
      const bite = 1 - Math.min(1, sp / 520);
      const lat = s.spin * ICE.curl * bite * (swept ? 1 - (1 - ICE.sweptCurl) * sweep : 1);
      const ux = s.vx / sp, uy = s.vy / sp;
      s.vx += (-ux * fric - uy * lat) * h;
      s.vy += (-uy * fric + ux * lat) * h;
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.angle += s.spin * h * 1.6;
      // Side boards: a stone that leaves the sheet is out of play.
      if (s.y < SHEET.top + 4 || s.y > SHEET.bottom - 4 || s.x > SHEET.backX + 26) {
        s.removed = true; s.moving = false; s.vx = 0; s.vy = 0;
      }
    }
    // Stone-on-stone: equal masses, exchange the normal component.
    for (let i = 0; i < stones.length; i++) {
      for (let j = i + 1; j < stones.length; j++) {
        const a = stones[i], b = stones[j];
        if (a.removed || b.removed) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy, min = SHEET.stoneR * 2;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        const imp = (1 + ICE.restitution) / 2 * rel;
        a.vx -= imp * nx; a.vy -= imp * ny;
        b.vx += imp * nx; b.vy += imp * ny;
        a.touched = b.touched = true;
        if (speedOf(a) > ICE.stopSpeed) a.moving = true;
        if (speedOf(b) > ICE.stopSpeed) b.moving = true;
        hits.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, force: rel });
      }
    }
  }
  return hits;
}

export function anyMoving(stones) {
  return stones.some((s) => !s.removed && s.moving);
}

// Distance from the button (house centre); Infinity if not in the house.
export function houseDist(s) {
  const d = Math.hypot(s.x - SHEET.houseX, s.y - SHEET.houseY);
  return d <= SHEET.houseR + SHEET.stoneR ? d : Infinity;
}

// Score one end: only the team with the closest stone scores, one point
// per stone nearer the button than the opponent's best. A blank end
// (nobody in the house) keeps the hammer where it was.
export function scoreEnd(stones, hammer) {
  const live = stones.filter((s) => !s.removed);
  const best = { red: Infinity, blue: Infinity };
  for (const s of live) best[s.team] = Math.min(best[s.team], houseDist(s));
  if (best.red === Infinity && best.blue === Infinity) {
    return { scorer: null, points: 0, nextHammer: hammer, counting: [] };
  }
  const scorer = best.red < best.blue ? 'red' : 'blue';
  const other = scorer === 'red' ? 'blue' : 'red';
  const counting = live.filter((s) => s.team === scorer && houseDist(s) < best[other]);
  return {
    scorer, points: counting.length, counting,
    nextHammer: other, // the team that did not score throws last next end
  };
}
