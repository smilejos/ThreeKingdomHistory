/** 行軍路線：把經過點做成平滑曲線，並可取出「走到 p（0–1）為止」的部分。 */
export type XY = [number, number];

/** Catmull-Rom 取樣成折線 */
export function smooth(points: XY[], perSeg = 14): XY[] {
  if (points.length < 3) return densify(points, perSeg);
  const out: XY[] = [];
  const P = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) =>
        0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3),
      ) as XY);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function densify(points: XY[], n: number): XY[] {
  if (points.length < 2) return points;
  const [a, b] = points;
  // 兩點之間加一點弧度，比直線更像手繪箭頭
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const c: XY = [mx - dy * 0.12, my + dx * 0.12];
  const out: XY[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]);
  }
  return out;
}

/** 取前 p 比例的折線，回傳折線與前端方向角 */
export function partial(line: XY[], p: number): { pts: XY[]; head: XY; angle: number } {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    seg.push(d);
    total += d;
  }
  const target = total * Math.max(0, Math.min(1, p));
  const pts: XY[] = [line[0]];
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    if (acc + seg[i - 1] >= target) {
      const r = seg[i - 1] ? (target - acc) / seg[i - 1] : 0;
      const a = line[i - 1], b = line[i];
      pts.push([a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]);
      break;
    }
    acc += seg[i - 1];
    pts.push(line[i]);
  }
  const head = pts[pts.length - 1];
  // 用稍遠的前一點算方向，避免抖動
  let k = pts.length - 2;
  while (k > 0 && Math.hypot(head[0] - pts[k][0], head[1] - pts[k][1]) < 6) k--;
  const prev = pts[Math.max(0, k)];
  const angle = Math.atan2(head[1] - prev[1], head[0] - prev[0]);
  return { pts, head, angle };
}

export const toPath = (pts: XY[]) => (pts.length ? 'M' + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L') : '');
