import type { CompiledData } from '../data/schema';

const NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export function cnNum(n: number): string {
  if (n <= 10) return NUM[n];
  if (n < 20) return '十' + NUM[n - 10];
  return NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : '');
}

export const yearOf = (t: number) => Math.floor(t / 12);
export const monthOf = (t: number) => Math.floor(((t % 12) + 12) % 12) + 1;

/** 例如「建安五年 十月」 */
export function eraLabel(eras: CompiledData['eras'], t: number, polity?: string) {
  let era: CompiledData['eras'][number] | undefined;
  for (const e of eras) {
    if (e.t > t) break;
    if (e.polity === polity) era = e;
  }
  if (!era || (era.t1 !== undefined && t >= era.t1)) return undefined;
  const n = yearOf(t) - era.year1 + 1;
  return { era: era.name, year: n === 1 ? '元年' : `${cnNum(n)}年` };
}

export const monthLabel = (t: number) => `${cnNum(monthOf(t))}月`;

export function westernLabel(t: number) {
  const y = yearOf(t);
  return y > 0 ? `西元 ${y} 年` : `西元前 ${1 - y} 年`;
}

/** 年代線上的年份，例如「約前2070」「前221」「220」 */
export function yearText({ y, approx }: { y: number; approx: boolean }) {
  return (approx ? '約' : '') + (y > 0 ? `${y}` : `前${1 - y}`);
}
