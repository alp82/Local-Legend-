// Draws the map screen's own controls into assets/hud/ (docs/art.md). Run from mobile/:
//   node scripts/generate-hud-art.mjs
//   running-shoe: the walk button's shoe, mid-stride with speed lines (components/walk-bar.tsx);
//   compass-rose: the compass's dial, star and N, which turns with the map;
//   compass-ring: its gold ring and glass, which stays put (components/map-compass.tsx);
//   banner: the player's flag, large, for a card's medallion (components/reclaim-card.tsx).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { root, write } from './art-io.mjs';
import { blank, inPolygon as inPoints, paint } from './png.mjs';

const dir = join(root, 'assets', 'hud');
mkdirSync(dir, { recursive: true });

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smoothstep = (a, b, t) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));

/** The points of a path: 'M' start, then lines [x, y] and curves [cx1, cy1, cx2, cy2, x, y]. */
function path(start, ...parts) {
  const pts = [start];
  for (const p of parts) {
    if (p.length === 2) {
      pts.push(p);
      continue;
    }
    const [x0, y0] = pts[pts.length - 1];
    for (let k = 1; k <= 16; k++) {
      const t = k / 16;
      const m = 1 - t;
      pts.push([0, 1].map((i) => m ** 3 * [x0, y0][i] + 3 * m * m * t * p[i] + 3 * m * t * t * p[2 + i] + t ** 3 * p[4 + i]));
    }
  }
  return pts;
}

/** The same test, skipped outside the polygon's box (grown by `r`), which is most of the image. */
function boxed(pts, r, test) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) - r, Math.max(...xs) + r, Math.min(...ys) - r, Math.max(...ys) + r];
  return (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && test(x, y);
}
const inPolygon = (pts) => boxed(pts, 0, inPoints(pts));

/** Whether a point is inside a polygon, or within `r` of its edge. */
function grown(pts, r) {
  const inside = inPoints(pts);
  return boxed(pts, r, (x, y) => {
    if (inside(x, y)) return true;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      const l = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = l ? clamp01(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l) : 0;
      if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= r) return true;
    }
    return false;
  });
}

// ---------------------------------------------------------------------------
// The running shoe: pushing off its toe, heel up, heading right
// ---------------------------------------------------------------------------
{
  const [W, H] = [372, 276];
  const NAVY = [16, 30, 62];
  const img = blank(W, H);
  // Drawn flat, 240 units wide, then tipped forward onto its toe.
  const turn = (24 * Math.PI) / 180;
  const at = ([x, y]) => {
    const dx = (x - 120) * 1.08;
    const dy = (y - 70) * 1.08;
    return [222 + dx * Math.cos(turn) - dy * Math.sin(turn), 136 + dx * Math.sin(turn) + dy * Math.cos(turn)];
  };
  const shape = (start, ...parts) => path(start, ...parts).map(at);
  const upper = shape([14, 100], [8, 78, 22, 62, 14, 34], [12, 20, 26, 12, 34, 22], [44, 40, 64, 42, 78, 26], [84, 16, 92, 8, 102, 12], [112, 18, 114, 24, 122, 34], [140, 56, 158, 62, 184, 68], [214, 74, 230, 84, 230, 104]);
  const sole = shape([8, 94], [40, 96, 70, 98, 96, 98], [140, 98, 190, 102, 234, 96], [242, 100, 238, 116, 222, 119], [180, 124, 140, 122, 112, 118], [84, 114, 70, 122, 40, 124], [16, 125, 2, 112, 8, 94]);
  const tongue = shape([76, 30], [84, 16, 92, 8, 102, 12], [110, 16, 110, 22, 106, 28], [98, 38, 88, 42, 80, 40]);
  const cap = shape([176, 98], [176, 84, 182, 76, 190, 70], [216, 76, 230, 86, 230, 102]);
  const heel = shape([14, 98], [8, 78, 22, 62, 14, 36], [30, 46, 38, 64, 36, 98]);
  const collar = shape([14, 34], [12, 20, 26, 12, 34, 22], [44, 40, 64, 42, 78, 26], [80, 36], [64, 54, 40, 50, 30, 34]);
  const bolt = shape([72, 92], [104, 64], [102, 76], [132, 64], [98, 94], [100, 82]);
  const laces = [0, 1, 2].map((k) => shape([100 + k * 17, 30 + k * 11.5], [116 + k * 17, 24 + k * 12], [121 + k * 17, 31 + k * 12], [105 + k * 17, 38 + k * 11.5]));
  const whole = [grown(upper, 7), grown(sole, 7)];
  // Speed lines behind the heel.
  const bar = (x0, x1, y, r) => (x, y2) => x > x0 - r && x < x1 + r && Math.hypot(x - Math.max(x0, Math.min(x1, x)), y2 - y) <= r * smoothstep(x0 - r, x0 + 50, x) + 1.2;
  const lines = [bar(38, 96, 56, 6.5), bar(12, 84, 100, 6.5), bar(46, 118, 144, 6.5), bar(78, 150, 188, 6.5)];
  for (const l of lines) paint(img, l, () => NAVY);
  paint(img, (x, y) => whole.some((f) => f(x, y)), () => NAVY);
  paint(img, inPolygon(upper), (x, y) => mix([72, 112, 192], [32, 58, 122], clamp01((y - 50) / 150)));
  paint(img, inPolygon(heel), () => [246, 190, 66]);
  paint(img, inPolygon(cap), (x, y) => mix([255, 214, 106], [226, 154, 38], clamp01((y - 130) / 90)));
  paint(img, inPolygon(collar), () => [250, 206, 98]);
  paint(img, inPolygon(tongue), () => [255, 232, 170]);
  paint(img, grown(bolt, 3), () => NAVY);
  paint(img, inPolygon(bolt), () => [255, 214, 92]);
  for (const l of laces) {
    paint(img, grown(l, 2.4), () => NAVY);
    paint(img, inPolygon(l), () => [255, 250, 236]);
  }
  paint(img, grown(sole, 2.5), () => NAVY);
  paint(img, inPolygon(sole), (x, y) => {
    // Cream, with a gold tread along the bottom: how far down the tipped sole the point is.
    const down = (-(x - 222) * Math.sin(turn) + (y - 136) * Math.cos(turn)) / 1.08 + 70;
    return down > 112 ? [232, 160, 44] : mix([255, 255, 248], [240, 222, 184], clamp01((down - 94) / 18));
  });
  write(dir, 'running-shoe', img, 62, 46);
  console.log('hud/running-shoe: 62 × 46 dp');
}

// ---------------------------------------------------------------------------
// The banner: navy edged in gold, as the mines fly it, waving from a gold pole
// ---------------------------------------------------------------------------
{
  const N = 384;
  const img = blank(N, N);
  const DARK = [12, 20, 40];
  const cloth = path([84, 70], [140, 36, 190, 46, 226, 70], [262, 92, 304, 94, 344, 66], [306, 148], [344, 222], [304, 250, 262, 248, 226, 226], [190, 202, 140, 192, 84, 226]);
  const pole = [[72, 44], [84, 44], [84, 352], [72, 352]];
  const knob = (r) => (x, y) => Math.hypot(x - 78, y - 36) <= r;
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5;
    const l = i % 2 ? 21 : 48;
    return [198 + l * Math.sin(a), 134 - l * Math.cos(a)];
  });
  // Light and shade run down the folds.
  const fold = (x) => 0.5 + 0.5 * Math.sin(((x - 84) / 260) * Math.PI * 2 + 0.5);
  for (const shape of [grown(cloth, 16), grown(pole, 7), knob(24)]) paint(img, shape, () => DARK);
  paint(img, grown(cloth, 9), (x) => mix([196, 132, 36], [255, 220, 124], fold(x)));
  paint(img, inPolygon(cloth), (x) => mix([18, 40, 92], [58, 104, 188], fold(x)));
  paint(img, inPolygon(star), (x, y) => mix([255, 232, 150], [232, 168, 56], clamp01((y - 88) / 90)));
  paint(img, grown(pole, 1), (x) => mix([255, 226, 140], [176, 112, 30], clamp01((x - 72) / 12)));
  paint(img, knob(17), (x, y) => mix([255, 240, 184], [206, 142, 44], clamp01(Math.hypot(x - 73, y - 31) / 20)));
  write(dir, 'banner', img, 64, 64);
  console.log('hud/banner: 64 × 64 dp');
}

// ---------------------------------------------------------------------------
// The compass
// ---------------------------------------------------------------------------
{
  const N = 360;
  const C = N / 2;
  const DP = 60;
  const DIAL = 146;
  const polar = (deg, r) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)];
  const disc = (r) => (x, y) => Math.hypot(x - C, y - C) <= r;

  const rose = blank(N, N);
  paint(rose, disc(DIAL), (x, y) => mix([46, 84, 150], [10, 24, 54], smoothstep(0, 1, Math.hypot(x - C, y - C) / DIAL)));
  // The degree ring: a thin gold circle, ticks every 15°, and dots at east, south and west.
  paint(rose, (x, y) => Math.abs(Math.hypot(x - C, y - C) - 101) < 1.8, () => [156, 122, 54]);
  for (let deg = 0; deg < 360; deg += 15) {
    if (deg === 345 || deg === 0 || deg === 15) continue;
    if (deg % 90 === 0) {
      const [x0, y0] = polar(deg, 121);
      paint(rose, (x, y) => Math.abs(x - x0) + Math.abs(y - y0) < 13, () => [246, 214, 128]);
      continue;
    }
    const long = deg % 45 === 0;
    const [a, b] = [polar(deg, long ? 112 : 124), polar(deg, 138)];
    paint(rose, grown([a, b], long ? 3 : 2), () => (long ? [226, 184, 92] : [150, 124, 74]));
  }
  // The star: short points between the long ones, each lit on one side.
  const point = (deg, length, half, light, dark) => {
    const tip = polar(deg, length);
    for (const [side, color] of [[-1, light], [1, dark]]) {
      paint(rose, inPolygon([[C, C], polar(deg + side * 45, half), tip]), (x, y) => mix(color, color.map((c) => c * 0.72), clamp01(1 - Math.hypot(x - C, y - C) / length)));
    }
  };
  for (const deg of [45, 135, 225, 315]) point(deg, 74, 26, [214, 170, 84], [134, 94, 36]);
  for (const deg of [90, 180, 270]) point(deg, 106, 30, [255, 244, 212], [190, 162, 108]);
  point(0, 100, 30, [255, 112, 84], [176, 34, 24]);
  paint(rose, disc(15), () => [92, 58, 16]);
  paint(rose, disc(12.5), (x, y) => mix([255, 240, 180], [206, 146, 46], clamp01((y - C + 12) / 24)));
  // N, between the star's red point and the ring.
  const [l, r, t, b] = [C - 13, C + 13, C - 135, C - 105];
  const letter = [[[l, b], [l, t], [l + 7, t], [l + 7, b]], [[r - 7, b], [r - 7, t], [r, t], [r, b]], [[l, t], [l + 8, t], [r, b], [r - 8, b]]].map(inPolygon);
  paint(rose, (x, y) => letter.some((f) => f(x, y)), () => [255, 238, 190]);
  write(dir, 'compass-rose', rose, DP, DP);

  const ring = blank(N, N);
  const OUT = 176;
  const IN = 142;
  // Beveled gold, lit from the top left, between two dark lines.
  paint(ring, (x, y) => disc(OUT)(x, y) && !disc(IN)(x, y), (x, y) => {
    const d = Math.hypot(x - C, y - C);
    const light = ((x - C) * -0.5 + (y - C) * -0.86) / d;
    const u = (d - IN) / (OUT - IN);
    if (u < 0.1 || u > 0.92) return [58, 36, 10];
    if (u > 0.46 && u < 0.56) return [255, 240, 186];
    return mix([140, 88, 24], [255, 220, 124], clamp01(0.5 + 0.6 * light * (u > 0.5 ? 1 : -1)));
  });
  // The frame's four studs, at the corners, and the shade it casts on the dial.
  for (const deg of [45, 135, 225, 315]) {
    const [x0, y0] = polar(deg, (OUT + IN) / 2);
    paint(ring, (x, y) => Math.hypot(x - x0, y - y0) < 10, () => [70, 42, 10]);
    paint(ring, (x, y) => Math.hypot(x - x0, y - y0) < 7.5, (x, y) => mix([255, 246, 206], [204, 142, 44], clamp01((y - y0 + 7) / 14)));
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
      const o = (y * N + x) * 4;
      if (d >= IN || ring.data[o + 3] > 0) continue;
      // Glass: a light curve across the top left of the dial.
      const glare = Math.hypot(x - C + 26, y - C + 34) < 118 && Math.hypot(x - C - 14, y - C - 26) > 118 ? 0.2 * smoothstep(IN, IN - 14, d) : 0;
      const shade = 0.5 * smoothstep(IN - 16, IN, d);
      if (shade > glare) ring.data.set([2, 8, 24, Math.round(shade * 255)], o);
      else if (glare > 0) ring.data.set([255, 255, 255, Math.round(glare * 255)], o);
    }
  }
  write(dir, 'compass-ring', ring, DP, DP);
  console.log(`hud/compass-{rose,ring}: ${DP} dp`);
}
