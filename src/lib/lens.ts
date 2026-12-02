/**
 * 主題鏡頭：勢力更迭／思想與文藝／文明科技／重大事件。
 * 同一份事件資料依 topics 篩選；「重大事件」是各主題 importance 1 的總和。
 */
import { eventTopics, LENSES, type Lens, type TopicT } from '../data/schema';
import type { EventC } from './state';

export { LENSES, type Lens };

const STORE_KEY = 'history-map-lens';

export const isLens = (s: string | undefined): s is Lens => LENSES.some((l) => l.id === s);

/** 網址沒指定時沿用上次選的主題 */
export function initialLens(fromRoute: string | undefined): Lens {
  if (isLens(fromRoute)) return fromRoute;
  try { const s = localStorage.getItem(STORE_KEY) ?? undefined; if (isLens(s)) return s; } catch { /* 無痕模式等 */ }
  return 'power';
}
export function rememberLens(l: Lens) {
  try { localStorage.setItem(STORE_KEY, l); } catch { /* ignore */ }
}

/** 這個時間軸能不能用這個主題看（勢力更迭、重大事件一律可以） */
export function lensAvailable(lens: Lens, topics?: TopicT[]) {
  return lens === 'power' || lens === 'major' || !!topics?.includes(lens);
}

/** 文化類主題：勢力底圖調淡、旗幟縮小、只畫旅行路線 */
export const isCultureLens = (l: Lens) => l === 'thought-arts' || l === 'tech';

/**
 * 依主題篩選事件。還沒宣告主題的時間軸，勢力更迭維持原樣（全部事件），不受新功能影響。
 * detail：meta.detail（顯示到第幾級重要度）；重大事件只看 importance 1，不受 detail 影響。
 */
export function eventsForLens<E extends EventC>(events: E[], lens: Lens, eraTopics: TopicT[] | undefined, detail: number): E[] {
  if (lens === 'major') return events.filter((e) => e.importance === 1);
  const inDetail = events.filter((e) => e.importance <= detail);
  if (!eraTopics) return lens === 'power' ? inDetail : [];
  return inDetail.filter((e) => eventTopics(e).includes(lens));
}

/** 文化類事件在地圖上停留幾個月（之後縮小變淡，再消失）。數量多時可調短。 */
export const CULTURE_KEEP_MONTHS = 36;

/** 主題的代表色（時間軸上沒有勢力的文化事件用） */
export const TOPIC_COLOR: Record<TopicT, string> = { power: '#A8423A', 'thought-arts': '#8E5AA8', tech: '#2F8A8A' };

/** 事件類型 → 地圖圖示 */
export function eventIcon(e: Pick<EventC, 'type' | 'topics'>): string {
  switch (e.type) {
    case 'battle': case 'siege': return 'i-swords';
    case 'work': case 'belief': case 'invention': case 'building': case 'science': case 'journey': return `i-${e.type}`;
    case 'story': return eventTopics(e).includes('tech') ? 'i-invention' : 'i-work';
    default: return 'i-event';
  }
}

export const ICON_LEGEND: Record<'thought-arts' | 'tech', { icon: string; label: string }[]> = {
  'thought-arts': [
    { icon: 'i-work', label: '作品（詩文、書畫、典籍）' },
    { icon: 'i-belief', label: '思想與宗教' },
    { icon: 'i-journey', label: '交流與旅行' },
  ],
  tech: [
    { icon: 'i-invention', label: '發明與技術' },
    { icon: 'i-building', label: '工程與建築' },
    { icon: 'i-science', label: '天文、曆法、醫學' },
    { icon: 'i-journey', label: '交流與旅行' },
  ],
};
