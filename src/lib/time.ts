import type { CompiledData } from '../data/schema';

const NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export function cnNum(n: number): string {
  if (n <= 10) return NUM[n];
  if (n < 20) return '十' + NUM[n - 10];
  return NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : '');
}

export const yearOf = (t: number) => Math.floor(t / 12);
export const monthOf = (t: number) => Math.floor(((t % 12) + 12) % 12) + 1;

type Eras = CompiledData['eras'];

function activeEra(eras: Eras, t: number, polity?: string) {
  let era: Eras[number] | undefined;
  for (const e of eras) {
    if (e.t > t) break;
    if (e.polity === polity) era = e;
  }
  return !era || (era.t1 !== undefined && t >= era.t1) ? undefined : era;
}

/**
 * t 所屬的紀年年份（天文紀年）。歲首不是正月時（太初以前十月歲首），
 * 十月以後算下一個紀年年：漢五年十二月記為 -202-12，紀年年是 -201（前 202 年），與一般年表一致。
 */
function calendarYear(t: number, era?: Eras[number]) {
  const start = era?.yearStartMonth ?? 1;
  return yearOf(t) + Number(start > 1 && monthOf(t) >= start);
}

/** 例如「建安五年 十月」 */
export function eraLabel(eras: Eras, t: number, polity?: string) {
  const era = activeEra(eras, t, polity);
  if (!era) return undefined;
  const n = calendarYear(t, era) - era.year1 + 1;
  return { era: era.name, year: n === 1 ? '元年' : `${cnNum(n)}年` };
}

export const monthLabel = (t: number, date?: string) => `${date?.includes('-閏') ? '閏' : ''}${cnNum(monthOf(t))}月`;

/** 西元年份；有 eras 時依通行年表把紀年年整年對到同一個西元年（十月歲首的十至十二月算下一年）。 */
export function westernLabel(t: number, eras?: Eras) {
  const y = calendarYear(t, eras && activeEra(eras, t));
  return y > 0 ? `西元 ${y} 年` : `西元前 ${1 - y} 年`;
}

/** 是否落在只知道約略年代的時段（meta.approx_until 以前） */
export const isApprox = (meta: CompiledData['meta'], t: number) =>
  meta.approxUntil !== undefined && (t < meta.approxUntil || meta.approxUntil >= meta.end);

/** 年代線上的年份，例如「約前2070」「前221」「220」 */
export function yearText({ y, approx }: { y: number; approx: boolean }) {
  return (approx ? '約' : '') + (y > 0 ? `${y}` : `前${1 - y}`);
}
