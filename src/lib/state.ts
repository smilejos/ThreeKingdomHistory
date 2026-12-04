/**
 * 由編譯後資料計算「某時刻 t 的世界狀態」：郡的歸屬、勢力旗幟、進行中的事件與路線。
 * t 為月序數（year*12 + month-1），可帶小數。
 */
import type { CompiledData } from '../data/schema';
import { DEEP_C, DEEP_YEARS } from '../ui/timeScale';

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

/** 領袖空窗最多用鄰近一任代替多久（月）；更久就不寫人名，例如希臘城邦多半沒有單一領袖 */
const LEADER_GAP = 120;

/** t 時的領袖；剛好在兩任之間（或資料缺漏）時用最近的前一任，還沒有任何一任時用第一任，都差太遠就沒有 */
export function leaderAt(p: PolityC, t: number) {
  const hit = p.leadersT.find((l) => t >= l.t0 && t < l.t1);
  if (hit) return hit;
  let prev: PolityC['leadersT'][number] | undefined, first: PolityC['leadersT'][number] | undefined;
  for (const l of p.leadersT) {
    if (l.t0 <= t && (!prev || l.t0 >= prev.t0)) prev = l;
    if (!first || l.t0 < first.t0) first = l;
  }
  if (prev && t - prev.t1 < LEADER_GAP) return prev;
  return !prev && first && first.t0 - t < LEADER_GAP ? first : undefined;
}

/** 勢力一覽上的稱呼：朝廷、外族、改過國號的用當時的名稱，其他用領袖名字。t 超出存在時間時取頭尾 */
export function polityLabel(p: PolityC, t: number) {
  const at = Math.max(p.t0, Math.min(t, p.t1 - 0.01));
  const identity = identityAt(p, at);
  return p.kind === 'local' || p.kind === 'court' || p.kind === 'people' || identity !== p ? identity.name : leaderAt(p, at)?.name ?? identity.name;
}

/** 和某勢力有關的版圖變更（取得或失去土地）；沒指定勢力就是全部 */
export function changesOf(data: Data, polity?: string): Data['territory'] {
  if (!polity) return data.territory;
  const has = (o: Owner | undefined) => (Array.isArray(o) ? o.includes(polity) : o === polity);
  const before = new Map<string, Owner>();
  return data.territory.filter((c) => {
    const prev = before.get(c.unit);
    before.set(c.unit, c.owner);
    return has(prev) || has(c.owner);
  });
}

/** 事件「在場」的時間窗：從開始到結束月底，再延長 linger 個月淡出 */
export function eventWindow(e: EventC, linger = 1.5) {
  return { t0: e.t0, t1: e.t1 + 1 + linger };
}

/** 空檔快轉的上限：速度「中」時每秒最多前進幾個月 */
export const FAST_MAX = 12;

/** 空檔快轉時，大約幾秒抵達下一個錨點（事件或版圖變化）；越大，減速越早開始 */
export const ARRIVE_SECONDS = 1;

/** 數萬年的史前時間軸：整條（不計事件停頓）大約幾秒播完；接近下一個停靠點時的減速時間常數 */
export const DEEP_SWEEP_SECONDS = 60;
export const DEEP_ARRIVE_SECONDS = 0.4;
/** 考古模式且長度超過 DEEP_YEARS（臺灣史前）：時間軸用對數比例尺、空檔快轉不設上限 */
export const isDeepTime = (data: Data) => data.meta.mode === 'archaeology' && data.meta.end - data.meta.start > DEEP_YEARS * 12;

/**
 * 播放速度倍率（乘上「速度」按鈕；中＝每秒 1 個月）：
 * 1. 重大事件開始（與勢力更迭裡長期事件結局）的那個月：0.12（約停 9 秒）；一般事件：0.35（約停 2.3 秒）
 * 2. 事件卡還在畫面上：1（正常速度）
 * 3. 其餘空檔：速度 = 離下一個錨點的月數 ÷ ARRIVE_SECONDS，介於 1 與 FAST_MAX 之間。
 *    也就是不管空檔多長，都在大約 ARRIVE_SECONDS 秒內平順減速抵達下一個錨點。
 *    錨點：下一個事件；只有勢力更迭（power）時，版圖變化也算錨點。
 * power：勢力更迭主題。文化主題沒有「結局」，長期事件（如稷下學宮）結束時不放慢、不跳卡。
 * changes：當錨點的版圖變化；只看某個勢力時只給它的（changesOf）。
 */
export function pace(data: Data, t: number, power = true, changes = data.territory) {
  let rate = 1;
  for (const e of data.events) {
    if (e.t0 > t + 0.01) break;
    // 開始的那個月放慢；長期事件（如官渡）在結局那個月再放慢一次
    const atStart = t < e.t0 + (e.importance === 1 ? 1.1 : 0.8);
    const atEnd = power && e.t1 > e.t0 && t >= e.t1 && t < e.t1 + 1;
    if (e.importance === 1 && (atStart || atEnd)) rate = Math.min(rate, 0.12);
    else if (e.importance === 2 && (atStart || atEnd)) rate = Math.min(rate, 0.35);
  }
  if (rate < 1 || focusEvent(data, t, power)) return rate;

  // 上古時代事件之間常隔幾十年，空檔快轉上限放寬到每秒約 10 年；
  // 數萬年的史前時間軸（對數比例尺）不設上限，每段空檔約 DEEP_ARRIVE_SECONDS 秒走完，考古文化出現時也停靠
  const deep = isDeepTime(data);
  // 對數比例尺上等速前進：速度和「離終點的年數」成正比，整條（不計停頓）約 DEEP_SWEEP_SECONDS 秒
  const yearsLeft = (data.meta.end - t) / 12 + DEEP_C;
  const sweep = Math.log(((data.meta.end - data.meta.start) / 12 + DEEP_C) / DEEP_C) / DEEP_SWEEP_SECONDS;
  const max = deep ? sweep * yearsLeft * 12 : data.meta.mode === 'archaeology' ? FAST_MAX * 10 : FAST_MAX;
  const arrive = deep ? DEEP_ARRIVE_SECONDS : ARRIVE_SECONDS;
  const approach = (gap: number) => Math.max(1, Math.min(max, gap / arrive));
  let fast = max;
  const nextEvent = data.events.find((e) => e.t0 > t);
  if (nextEvent) fast = Math.min(fast, approach(nextEvent.t0 - t));
  if (deep) for (const c of data.cultures ?? []) if (c.t0 > t) fast = Math.min(fast, approach(c.t0 - t));
  if (power) {
    const nextChange = changes.find((c) => effectiveT(c.t, data) > t);
    if (nextChange) fast = Math.min(fast, approach(effectiveT(nextChange.t, data) - t));
  }
  return fast;
}

/** 事件開始後，卡片顯示到什麼時候 */
const headEnd = (e: EventC) => e.t0 + (e.importance === 1 ? 2.5 : 1.6);

/** 播放中按「上一個／下一個事件」跳出的卡片，什麼時候該收起來：顯示時間到了，或輪到更晚開始的事件 */
export function cardExpired(data: Data, e: EventC, t: number, endings = true) {
  return t >= headEnd(e) || (focusEvent(data, t, endings)?.t0 ?? -Infinity) > e.t0;
}

/** 目前應該顯示卡片的事件：最近開始、仍在時間窗內、重要度最高者 */
export function focusEvent(data: Data, t: number, endings = true): EventC | undefined {
  let best: EventC | undefined;
  for (const e of data.events) {
    if (e.t0 > t) break;
    if (e.importance > 2) continue;
    const inHead = t < headEnd(e);
    const inEnd = endings && t >= e.t1 && t < e.t1 + 1.3; // 長期事件的結局（只有勢力更迭）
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
