import type { WorldData } from '../data/schema';

/**
 * 並排年代線的版面：各地區的時期排在同一條年份刻度上，橫著看就是同一年。
 * 全部由 data/timelines/*.yaml 算出來，不需要手寫內容。
 */
type Period = WorldData['timelines'][string][number];
/** lane：同一欄裡年代重疊的時期左右並排（0 左、1 右）；省略＝佔滿整欄 */
export type Card = { p: Period; y0: number; y1: number; top: number; bottom: number; deep: boolean; lane?: 0 | 1 };
export type Layout = { columns: Card[][]; height: number; first: number; last: number; pos: (y: number) => number; year: (px: number) => number };

/** 並排年代線的網址：#/together */
export const PARALLEL = 'together';
/** 有年代線的地區（兩個以上才有得並排） */
export const parallelRegions = (world: WorldData) => world.regions.filter((r) => r.ready && world.timelines[r.id]?.length);

/** 每年的基本高度（像素） */
const PX_PER_YEAR = 0.36;
/** 每格最小高度：太短的時期（秦、隋、鄭氏）撐到看得清楚，撐開的是刻度本身，所以各欄仍然對齊 */
const MIN_CARD = 56;
/** 比這更早開始的時期（臺灣史前）不照比例畫，從最上面開始並標出起點 */
const DEEP_BEFORE = -5000;

/** 重疊超過這麼多年就左右並排（希臘化時代與羅馬共和）；更短的重疊（南宋與元、大航海與鄭氏）照舊由上往下接 */
const SIDE_BY_SIDE = 100;

/** 一個地區的時期排成一欄 */
function column(ps: Period[], first: number, last: number): Omit<Card, 'top' | 'bottom'>[] {
  const endOf = (p: Period) => p.end?.y ?? last;
  // 先決定左右：和左邊最後一格重疊太久，就放右邊
  const lanes: (0 | 1)[] = [];
  let left: Period | undefined;
  for (const p of ps) {
    const side = left && endOf(left) - p.start.y >= SIDE_BY_SIDE ? 1 : 0;
    lanes.push(side);
    if (!side) left = p;
  }
  const half = ps.map((p, i) => ps.some((q, j) => lanes[j] !== lanes[i] && p.start.y < endOf(q) && q.start.y < endOf(p)));
  // 每格畫到下一格開始為止：中間的空檔（例如 220–265）含在前一格的說明裡（東漢「含三國」）；
  // 短暫重疊時後一格從前一格結束畫起，標示的年份不變；左右並排的格子照自己的起訖畫
  const top = ps.map((p, i) => {
    const prev = ps.slice(0, i).reverse().find((_, k) => lanes[i - 1 - k] === lanes[i]);
    return Math.max(first, p.start.y, prev?.end?.y ?? first);
  });
  return ps.map((p, i) => ({
    p, y0: top[i], y1: half[i] ? endOf(p) : top[i + 1] ?? last, deep: p.start.y < first,
    ...(half[i] ? { lane: lanes[i] } : {}),
  }));
}

export function layoutParallel(timelines: Period[][], now = new Date().getFullYear()): Layout {
  const starts = timelines.flat().map((p) => p.start.y).filter((y) => y >= DEEP_BEFORE);
  const first = Math.min(...starts), last = now + 1;
  const raw = timelines.map((ps) => column(ps, first, last));

  // 刻度：以所有時期的起訖切段，每段內等比例；太短的格子把它涵蓋的段一起撐高
  const cuts = [...new Set(raw.flat().flatMap((c) => [c.y0, c.y1]))].sort((a, b) => a - b);
  const h = cuts.slice(1).map((y, i) => (y - cuts[i]) * PX_PER_YEAR);
  const span = raw.flat().map((c) => [cuts.indexOf(c.y0), cuts.indexOf(c.y1)] as const);
  for (let round = 0; round < 8; round++) for (const [a, b] of span) {
    const sum = h.slice(a, b).reduce((s, v) => s + v, 0);
    if (sum > 0 && sum < MIN_CARD) for (let i = a; i < b; i++) h[i] *= MIN_CARD / sum;
  }
  const at = [0]; h.forEach((v) => at.push(at[at.length - 1] + v));
  const seg = (list: number[], v: number) => Math.max(0, Math.min(h.length - 1, list.findIndex((x) => x > v) - 1 < 0 ? (v < list[0] ? 0 : h.length - 1) : list.findIndex((x) => x > v) - 1));
  const pos = (y: number) => { const i = seg(cuts, y); return at[i] + ((y - cuts[i]) / (cuts[i + 1] - cuts[i])) * h[i]; };
  const year = (px: number) => { const i = seg(at, px); return Math.max(first, Math.min(now, Math.floor(cuts[i] + ((px - at[i]) / h[i]) * (cuts[i + 1] - cuts[i]) + 1e-6))); };
  return { columns: raw.map((cs) => cs.map((c) => ({ ...c, top: pos(c.y0), bottom: pos(c.y1) }))), height: at[at.length - 1], first, last, pos, year };
}

/** 左側年份刻度：先放 500 的倍數，再放 100、50 的倍數，太擠的跳過（西元前以畫面上的年數取整） */
export function parallelTicks({ first, last, pos }: Layout, gap = 30) {
  const placed: { y: number; px: number; major: boolean }[] = [];
  for (const step of [500, 100, 50]) for (let y = first; y < last; y++) {
    if ((y > 0 ? y : 1 - y) % step) continue;
    const px = pos(y);
    if (placed.every((t) => Math.abs(t.px - px) >= gap)) placed.push({ y, px, major: step === 500 });
  }
  return placed.sort((a, b) => a.y - b.y);
}
