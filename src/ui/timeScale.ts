/**
 * 分段時間軸的比例尺：目前時間前後約 10 年放大成「主要區塊」，其餘年份壓縮在兩側。
 * 每一段內部仍是線性的實際年份，只是兩側每年佔的寬度比較小。
 * 回傳的位置是 0–1（橫軸寬度的比例）。
 */

/** 主要區塊涵蓋的月數（10 年） */
export const FOCUS_MONTHS = 120;
/** 主要區塊佔橫軸寬度的比例 */
export const FOCUS_SHARE = 0.72;

export type Seg = { m0: number; m1: number; p0: number; p1: number };
export type TimeScale = {
  /** 主要區塊的起訖（月序數）；整段時間不長時等於 start/end */
  f0: number;
  f1: number;
  segs: Seg[];
  x: (m: number) => number;
  inv: (p: number) => number;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** linear：不分段、整條等比例（上古時代年代只能推估，不放大單一年份） */
export function makeScale(start: number, end: number, t: number, linear = false): TimeScale {
  let segs: Seg[];
  let f0 = start, f1 = end;
  if (linear || end - start <= FOCUS_MONTHS * 2) {
    // 時間軸本身就短，不需要分段
    segs = [{ m0: start, m1: end, p0: 0, p1: 1 }];
  } else {
    f0 = clamp(t - FOCUS_MONTHS / 2, start, end - FOCUS_MONTHS);
    f1 = f0 + FOCUS_MONTHS;
    // 兩側依各自的年數分配剩下的寬度：隨時間推移連續變化，不會突然跳動
    const left = f0 - start, right = end - f1;
    const side = 1 - FOCUS_SHARE;
    const pl = side * (left / (left + right));
    const pr = side - pl;
    segs = [
      { m0: start, m1: f0, p0: 0, p1: pl },
      { m0: f0, m1: f1, p0: pl, p1: 1 - pr },
      { m0: f1, m1: end, p0: 1 - pr, p1: 1 },
    ];
  }
  const x = (m: number) => {
    const mm = clamp(m, start, end);
    const s = segs.find((g) => mm <= g.m1) ?? segs[segs.length - 1];
    return s.m1 === s.m0 ? s.p0 : s.p0 + ((mm - s.m0) / (s.m1 - s.m0)) * (s.p1 - s.p0);
  };
  const inv = (p: number) => {
    const pp = clamp(p, 0, 1);
    const s = segs.find((g) => pp <= g.p1 && g.p1 > g.p0) ?? segs[segs.length - 1];
    return s.p1 === s.p0 ? s.m0 : s.m0 + ((pp - s.p0) / (s.p1 - s.p0)) * (s.m1 - s.m0);
  };
  return { f0, f1, segs, x, inv };
}

/**
 * 刻度：主要區塊每年一格（每年等寬）；兩側壓縮區每 10 年一格。
 * 文字標籤依優先序放置：起訖年 > 主要區塊 > 兩側的 100／50 倍數 > 其他 10 年；
 * 和已放的標籤太近的只畫刻度線、不寫字。
 */
export function makeTicks(scale: TimeScale, start: number, end: number, widthPx: number) {
  const y0 = Math.floor(start / 12), y1 = Math.floor(end / 12);
  const split = scale.segs.length > 1;
  const inFocus = (y: number) => !split || (y * 12 >= scale.f0 - 0.01 && y * 12 <= scale.f1 + 0.01);
  const cand = new Map<number, number>(); // year → 優先序（越小越重要）
  const add = (y: number, pr: number) => { if (y >= y0 && y <= y1) cand.set(y, Math.min(pr, cand.get(y) ?? 9)); };
  add(y0, 0);
  add(y1, 0);
  if (split) {
    for (let y = Math.ceil(scale.f0 / 12); y * 12 <= scale.f1; y++) add(y, 1);
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) if (!inFocus(y)) add(y, y % 100 === 0 ? 2 : y % 50 === 0 ? 3 : 4);
  } else {
    // 時間軸短、不分段：照總長挑刻度間隔
    const span = y1 - y0;
    const step = span <= 25 ? 2 : span <= 60 ? 5 : span <= 150 ? 10 : span <= 400 ? 50 : 100;
    // 西元前以畫面上的年數取整（天文紀年 -1699 顯示為「前1700」）
    for (let y = y0; y <= y1; y++) if ((y > 0 ? y : 1 - y) % step === 0) add(y, 1);
  }
  const placed: number[] = [];
  const ticks = [...cand.entries()]
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .map(([y, pr]) => {
      const px = scale.x(y * 12) * widthPx;
      const label = placed.every((q) => Math.abs(q - px) >= 30);
      if (label) placed.push(px);
      return { y, ctx: pr >= 2, label };
    });
  return ticks.sort((a, b) => a.y - b.y);
}
