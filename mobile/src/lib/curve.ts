// A smooth line through a few points, for drawing one from plain shapes (components/trail-line.tsx).

export type Point = readonly [number, number];

/** Points along a smooth curve through `through` (Catmull-Rom), `steps` from each to the next. */
export function curve(through: readonly Point[], steps = 8): Point[] {
  const out: Point[] = [through[0]];
  for (let i = 0; i < through.length - 1; i++) {
    const p1 = through[i];
    const p2 = through[i + 1];
    const p0 = through[i - 1] ?? p1;
    const p3 = through[i + 2] ?? p2;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const at = (k: 0 | 1) =>
        0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  return out;
}

/** Points every `gap` along a line, from its start. */
export function dotsAlong(line: readonly Point[], gap: number): Point[] {
  const out: Point[] = [line[0]];
  let left = gap;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    const length = Math.hypot(bx - ax, by - ay);
    let at = left;
    for (; at <= length; at += gap) out.push([ax + ((bx - ax) * at) / length, ay + ((by - ay) * at) / length]);
    left = at - length;
  }
  return out;
}
