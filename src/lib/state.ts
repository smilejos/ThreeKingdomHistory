/**
 * 由編譯後資料計算「某時刻 t 的世界狀態」：郡的歸屬、勢力旗幟、進行中的事件與路線。
 * t 為月序數（year*12 + month-1），可帶小數。
 */
import type { CompiledData } from '../data/schema';

export type Owner = string | string[] | null;
export type Data = CompiledData;
export type PolityC = Data['polities'][number];
export type EventC = Data['events'][number];

/** 版圖變更在該月的後段才生效，讓路線動畫先跑、顏色後變 */
export const CHANGE_LAG = 0.75;

export function effectiveT(changeT: number, data: Data) {
  if (changeT <= data.meta.start || changeT >= data.meta.end) return changeT;
  // 避免最後一次交接落在時間軸停止之後。
  return Math.min(changeT + CHANGE_LAG, data.meta.end);
}

/** 回傳 t 時每個郡的歸屬。territory 已依時間排序。 */
export function ownershipAt(data: Data, t: number): Map<string, Owner> {
  const m = new Map<string, Owner>();
  for (const c of data.territory) {
    if (effectiveT(c.t, data) > t) break;
    m.set(c.unit, c.owner);
  }
  return m;
}

/** 用於 memo：只有跨過某個變更點時才需要重算 */
export function ownershipKey(data: Data, t: number) {
  let n = 0;
  for (const c of data.territory) {
    if (effectiveT(c.t, data) > t) break;
    n++;
  }
  return n;
}

export const inSpan = (t: number, a: { t0: number; t1: number }) => t >= a.t0 && t < a.t1;

export function identityAt(p: PolityC, t: number) {
  let identity: { name: string; flag?: string } = p;
  for (const entry of p.identitiesT ?? []) {
    if (entry.t0 > t) break;
    identity = entry;
  }
  return identity;
}

export function capitalAt(p: PolityC, t: number) {
  return p.capitalsT.find((c) => t >= c.t0 && t < c.t1);
}

export function leaderAt(p: PolityC, t: number) {
  return p.leadersT.find((l) => t >= l.t0 && t < l.t1) ?? p.leadersT[p.leadersT.length - 1];
}

/** 事件「在場」的時間窗：從開始到結束月底，再延長 linger 個月淡出 */
export function eventWindow(e: EventC, linger = 1.5) {
  return { t0: e.t0, t1: e.t1 + 1 + linger };
}

/** 空檔快轉的上限：速度「中」時每秒最多前進幾個月 */
export const FAST_MAX = 12;

/**
 * 播放速度倍率：
 * - 重大／一般事件開始（與長期事件結局）的那個月放慢，好讓小朋友看清楚
 * - 事件卡還在畫面上時用正常速度
 * - 其餘的空檔依「離下一個事件／版圖變更多遠」快轉，越接近越慢，所以事件稀疏的朝代會自動播得快
 */
export function pace(data: Data, t: number) {
  let rate = 1;
  for (const e of data.events) {
    if (e.t0 > t + 0.01) break;
    // 開始的那個月放慢；長期事件（如官渡）在結局那個月再放慢一次
    const atStart = t < e.t0 + (e.importance === 1 ? 1.1 : 0.8);
    const atEnd = e.t1 > e.t0 && t >= e.t1 && t < e.t1 + 1;
    if (e.importance === 1 && (atStart || atEnd)) rate = Math.min(rate, 0.12);
    else if (e.importance === 2 && (atStart || atEnd)) rate = Math.min(rate, 0.35);
  }
  if (rate < 1 || focusEvent(data, t)) return rate;

  // gap：距離下一個錨點幾個月；lead：提前幾個月回到正常速度
  // 上古時代事件之間常隔幾十年，空檔快轉上限放寬到每秒約 10 年
  const max = data.meta.mode === 'archaeology' ? FAST_MAX * 10 : FAST_MAX;
  const ramp = (gap: number, lead: number) => Math.max(1, Math.min(max, 1 + (gap - lead) / 4));
  let fast = max;
  const nextEvent = data.events.find((e) => e.t0 > t);
  if (nextEvent) fast = Math.min(fast, ramp(nextEvent.t0 - t, 6));
  const nextChange = data.territory.find((c) => effectiveT(c.t, data) > t);
  if (nextChange) fast = Math.min(fast, ramp(effectiveT(nextChange.t, data) - t, 1.5));
  return fast;
}

/** 目前應該顯示卡片的事件：最近開始、仍在時間窗內、重要度最高者 */
export function focusEvent(data: Data, t: number): EventC | undefined {
  let best: EventC | undefined;
  for (const e of data.events) {
    if (e.t0 > t) break;
    if (e.importance > 2) continue;
    const head = e.t0 + (e.importance === 1 ? 2.5 : 1.6);
    const inHead = t < head;
    const inEnd = t >= e.t1 && t < e.t1 + 1.3; // 長期事件的結局
    if (!inHead && !inEnd) continue;
    if (!best || e.importance < best.importance || (e.importance === best.importance && e.t0 >= best.t0)) best = e;
  }
  return best;
}

export function trackAt(track: Data['tracks'][number], t: number) {
  if (track.t1 !== undefined && t >= track.t1) return undefined;
  let cur: string | undefined;
  for (const p of track.pointsT) if (p.t <= t) cur = p.place;
  return cur;
}
