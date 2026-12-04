/**
 * 史實資料的 schema（建置時用 zod 驗證，前端只 import 型別）。
 * 修改這裡時，請同步更新 .claude/skills/history-data/SKILL.md。
 */
import { z } from 'zod';

/** 日期字串：[~]YYYY[-MM[-DD]]，月份為史書紀月（農曆月），年為該年號年對應的西元年。
 *  "~" 表示推估。負數年為西元前（天文紀年：-1 = 西元前 2 年）。 */
export const DateStr = z.string().regex(/^~?-?\d{1,5}(-(0[1-9]|1[0-2]|閏(0[1-9]|1[0-2])))?(-(0[1-9]|[12]\d|30))?$/, '日期格式應為 [~]YYYY[-MM[-DD]]');
export const Id = z.string().regex(/^[a-z0-9]+(\.[a-z0-9-]+)+$/, 'id 格式：<命名空間>.<slug>，小寫英數與連字號');
export const Coord = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const Status = z.enum(['draft', 'reviewed']);
const Sources = z.array(z.string()).default([]);

export const Place = z.object({
  id: Id,
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  kind: z.enum(['capital', 'city', 'pass', 'ford', 'fort', 'battlefield', 'mountain', 'hometown', 'site']),
  coord: Coord,
  /** 1 = 一直顯示；2 = 放大一級；3 = 只在事件或近距離時顯示 */
  tier: z.number().int().min(1).max(3),
  modern: z.string().optional(),
  exists: z.object({ from: DateStr.optional(), to: DateStr.optional() }).optional(),
  kid: z.string().optional(),
  conf: z.enum(['high', 'medium', 'low']).default('medium'),
  status: Status.default('draft'),
});

export const TimedRef = z.object({ from: DateStr, to: DateStr.optional() });

export const Polity = z.object({
  id: Id,
  name: z.string(),
  /** 旗幟上的字（通常是姓氏） */
  flag: z.string().max(2).optional(),
  identities: z.array(z.object({ from: DateStr, name: z.string(), flag: z.string().max(2) })).default([]),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  kind: z.enum(['court', 'warlord', 'local', 'people']),
  active: z.object({ from: DateStr, to: DateStr.optional() }),
  leaders: z.array(TimedRef.extend({ name: z.string(), title: z.string().optional() })).default([]),
  /** 根據地；沒有領地時也會在此處插旗（例如劉備寄居新野） */
  capitals: z.array(TimedRef.extend({ place: Id })).default([]),
  /** 上古勢力：我們怎麼知道它存在（同事件的 evidence），attested 寫最早的證據，例如「武丁時期甲骨文」 */
  evidence: z.array(z.enum(['legend', 'record', 'inscription', 'archaeology'])).optional(),
  attested: z.string().optional(),
  kid: z.string().optional(),
  sources: Sources,
  status: Status.default('draft'),
});

/** 版圖變更：某時間起，某郡歸屬某勢力。owner 為陣列表示對峙（多方爭奪）；null 表示無人有效統治 */
export const TerritoryChange = z.object({
  t: DateStr,
  unit: z.string(),
  owner: z.union([Id, z.array(Id).min(2), z.null()]),
  event: Id.optional(),
  note: z.string().optional(),
});

/** 主題：勢力更迭／思想與文藝／文明科技 */
export const TOPICS = ['power', 'thought-arts', 'tech'] as const;
export const Topic = z.enum(TOPICS);
export type TopicT = z.infer<typeof Topic>;
/** 畫面上的主題鏡頭 */
export type Lens = TopicT;
export const LENSES: { id: Lens; name: string }[] = [
  { id: 'power', name: '勢力更迭' }, { id: 'thought-arts', name: '思想與文藝' }, { id: 'tech', name: '文明科技' },
];
/** 文化類事件類型（決定地圖圖示） */
export const CULTURE_TYPES = ['work', 'belief', 'invention', 'building', 'science', 'journey'] as const;
/** 事件沒寫 topics 時依類型推定；story、journey 沒有預設，要明寫 */
export function eventTopics(e: { type: string; topics?: TopicT[] }): TopicT[] {
  if (e.topics?.length) return e.topics;
  if (e.type === 'work' || e.type === 'belief') return ['thought-arts'];
  if (e.type === 'invention' || e.type === 'building' || e.type === 'science') return ['tech'];
  if (e.type === 'story' || e.type === 'journey') return [];
  return ['power'];
}

export const Waypoint = z.union([Id, Coord]);
export const Route = z.object({
  polity: Id,
  kind: z.enum(['march', 'naval', 'raid', 'retreat', 'migration', 'journey']),
  path: z.array(Waypoint).min(2),
  start: DateStr.optional(),
  end: DateStr.optional(),
  label: z.string().optional(),
});

export const Event = z.object({
  id: Id,
  /** work 作品（詩文、典籍、書畫）、belief 思想宗教、invention 發明技術、building 工程建築、science 天文曆法醫學地理、journey 交流旅行 */
  type: z.enum(['battle', 'siege', 'politics', 'alliance', 'death', 'succession', 'migration', 'founding', 'surrender', 'story', ...CULTURE_TYPES]),
  title: z.string(),
  start: DateStr,
  end: DateStr.optional(),
  place: Id,
  /** 1 = 重大（自動播放會停下來講解）；2 = 一般（顯示卡片）；3 = 次要（只在地圖上標記） */
  importance: z.number().int().min(1).max(3),
  /** polity：地圖上的勢力；不是勢力的一方（族群、部落、民眾隊伍）改寫 name，例如「賽德克族」，兩者擇一。
   *  team：同一陣營用同一數字（例如赤壁的孫、劉同為 1）；省略時各自一隊 */
  sides: z.array(z.object({ polity: Id.optional(), name: z.string().min(1).max(14).optional(), leaders: z.array(z.string()).default([]), troops: z.string().optional(), team: z.number().int().optional() })
    .refine((s) => !s.polity !== !s.name, 'sides 的每一方要寫 polity 或 name，擇一')).default([]),
  /** 篩選事件用：和哪些勢力有關。事件卡不顯示；sides、路線裡已有的不用寫，只有程式推算不到時才寫（例如事件發生在地圖外、原住民族的土地上） */
  related: z.array(Id).min(1).optional(),
  /** 勝方：勢力 ID，或 sides 裡某一方的 name */
  winner: z.string().optional(),
  /** 給國小學童看的說明，80 字以內，口語、正向、避免血腥細節 */
  kid: z.string().max(120),
  /** 進階補充（家長、老師） */
  detail: z.string().optional(),
  routes: z.array(Route).default([]),
  /** 我們怎麼知道這件事：傳說／後世史書記載／當時的文字（甲骨文、銘文）／考古發現。上古時代必填，其他時代選填 */
  evidence: z.array(z.enum(['legend', 'record', 'inscription', 'archaeology'])).optional(),
  /** 屬於哪些主題；省略時依 type 推定（見 eventTopics） */
  topics: z.array(Topic).min(1).optional(),
  /** 相關人物（作者、發明者、旅行者），事件卡顯示 */
  people: z.array(z.string()).optional(),
  sources: Sources,
  status: Status.default('draft'),
});

/** 考古學文化：地圖上以淡色光暈表示大致分布範圍（不是國界） */
export const Culture = z.object({
  id: Id,
  name: z.string(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  from: DateStr,
  to: DateStr,
  /** 光暈中心與半徑（經緯度），angle 為順時針旋轉角度 */
  at: Coord,
  rx: z.number().positive(),
  ry: z.number().positive(),
  angle: z.number().default(0),
  /** archaeology：考古學文化（預設）；people：族群分布（例如臺灣原住民族），圖例分開列 */
  kind: z.enum(['archaeology', 'people']).default('archaeology'),
  kid: z.string().max(120),
  /** 和史書中的朝代有什麼關係（例如「可能是夏」），沒有就省略 */
  link: z.string().optional(),
  sources: Sources,
  status: Status.default('draft'),
});

/** 年號。year1 為元年正月所在的西元年。歲首不是正月時，以 yearStartMonth 指定。 */
export const Era = z.object({
  name: z.string(), start: DateStr, year1: z.number().int(), polity: Id.optional(), to: DateStr.optional(),
  yearStartMonth: z.number().int().min(1).max(12).optional(),
});
export const Track = z.object({
  id: z.string(), name: z.string(), icon: z.string(), end: DateStr.optional(),
  points: z.array(z.object({ t: DateStr, place: Id })),
});

// ── 入口：世界地圖、地區年代線 ──
export const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'id 格式：小寫英數與連字號');
export const Region = z.object({ id: Slug, name: z.string(), at: Coord, label: Coord });
/** 資料來源（data/world/sources.yaml）：畫面右上角「資料來源」面板依此產生 */
export const DataSource = z.object({
  id: Slug,
  name: z.string(),
  /** 用在哪裡（孩子也看得懂的一句話） */
  use: z.string(),
  license: z.string(),
  url: z.string().url().optional(),
  /** 只和哪些地區有關（省略＝全部）；面板會把目前地區的放前面 */
  regions: z.array(Slug).optional(),
  note: z.string().optional(),
});
export const Civilization = z.object({
  id: Slug, name: z.string(), where: z.string(), since: DateStr, at: Coord,
  r: z.number().positive().max(15), side: z.enum(['n', 's', 'e', 'w']).default('s'),
});
export const Period = z.object({
  id: Slug, name: z.string(), start: DateStr, end: DateStr.optional(), note: z.string().optional(),
  era: z.string().optional(), from: DateStr.optional(),
});

/** 年份：天文紀年＋是否約略 */
export type Year = { y: number; approx: boolean };
export const toYear = (d: string): Year => ({ y: Math.floor(toT(d) / 12), approx: d.startsWith('~') });

/** 編譯後的入口資料 public/data/world.json */
export type WorldData = {
  regions: (z.infer<typeof Region> & { ready: boolean })[];
  sources: z.infer<typeof DataSource>[];
  civilizations: (Omit<z.infer<typeof Civilization>, 'since'> & { since: Year })[];
  timelines: Record<string, {
    id: string; name: string; note?: string; start: Year; end?: Year;
    era?: string; from?: number;
    /** 標示「至今」的時期，地圖資料做到哪一年（含） */
    until?: number;
    /** 這個時間軸支援的主題（勢力更迭一律支援，省略） */
    topics?: TopicT[];
  }[]>;
};

export type PlaceT = z.infer<typeof Place>;
export type PolityT = z.infer<typeof Polity>;
export type TerritoryChangeT = z.infer<typeof TerritoryChange>;
export type EventT = z.infer<typeof Event>;
export type CultureT = z.infer<typeof Culture>;
export type RouteT = z.infer<typeof Route>;
export type EraT = z.infer<typeof Era>;
export type TrackT = z.infer<typeof Track>;

/** 日期字串 → 月序數（year*12 + month-1 + (day-1)/30）。閏月視同該月後半。 */
export function toT(d: string): number {
  const s = d.replace(/^~/, '');
  const m = s.match(/^(-?\d+)(?:-(閏)?(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) throw new Error(`bad date ${d}`);
  const y = Number(m[1]);
  const mo = m[3] ? Number(m[3]) - 1 + (m[2] ? 0.5 : 0) : 0;
  const day = m[4] ? (Number(m[4]) - 1) / 30 : 0;
  return y * 12 + mo + day;
}

const BBox = z.tuple([z.number(), z.number(), z.number(), z.number()])
  .refine(([x0, y0, x1, y1]) => x0 < x1 && y0 < y1, '範圍應為 [minLon, minLat, maxLon, maxLat]');
/** 單元集的地圖設定（data/geo/<單元集>-units.yaml 的 map:） */
export const UnitSetMap = z.object({
  projection: z.object({ parallels: z.tuple([z.number(), z.number()]), center: z.number() }),
  units_bbox: BBox,
  units_lat: z.number(),
  /** 陸地輪廓來源，依序疊加；後面的來源會取代前面來源中「中心落在它裡面」的島塊（例如用內政部的臺灣取代 Natural Earth 的臺灣） */
  land: z.array(z.enum(['ne50m', 'ne10m', 'tw-moi'])).default(['ne50m']),
  /** 郡格只裁切到這些陸地來源（省略＝同 land）；例如臺灣的格子只留在內政部的島上，不會長到福建沿岸，底圖仍畫福建 */
  units_land: z.array(z.enum(['ne50m', 'ne10m', 'tw-moi'])).optional(),
  /** 郡界演算法中種子點的影響半徑（度）；範圍小的地圖（臺灣）要調小 */
  seed_radius: z.number().positive().default(1.15),
  /** 小於這個面積（平方度）的碎塊捨去；有小島要獨立成格時調小 */
  min_area: z.number().positive().default(0.02),
  /** 地形陰影的誇張倍率；範圍小的地圖要調小，否則山勢太重 */
  relief_z: z.number().positive().default(7),
  /** 地形資料解析度：60s＝ETOPO 1 弧分（約 1.8 公里，全國尺度夠用）；15s＝ETOPO 15 弧秒（約 450 公尺，
   *  範圍小的地圖用，例如臺灣），只在 relief_bbox 內使用，需先由 tools/fetch-raw.sh 下載對應圖塊 */
  relief_dem: z.enum(['60s', '15s']).default('60s'),
  /** 底圖不畫的湖：Natural Earth 的湖名，或整類（'Reservoir' = 現代水庫） */
  skip_lakes: z.array(z.string()).default([]),
  base_bbox: BBox,
  relief_bbox: BBox,
  view: BBox,
  /** 選填：地圖上的大區名稱 → 合併哪些 zhou（只影響畫面標籤；滑鼠提示仍顯示原 zhou） */
  label_groups: z.record(z.array(z.string())).optional(),
});
export type UnitSetMapT = z.infer<typeof UnitSetMap>;
/** 前端需要的地圖設定 */
export type MapMeta = { parallels: [number, number]; center: number; view: [number, number, number, number]; /** zhou → 畫面上的大區名稱 */ labels?: Record<string, string> };

/** 編譯後輸出給前端的資料 */
export type CompiledData = {
  /** detail：預設顯示到第幾級重要度的事件（1 只看重大、2 加一般、3 全部）；畫面上可由「事件多寡」切換；版圖變更不受影響 */
  /** approxUntil：這個時間點以前只顯示約略的西元年（不顯示月份與紀年） */
  meta: { title: string; unitSet: string; map: MapMeta; start: number; end: number; detail: number; approxUntil?: number; mode?: 'archaeology'; territoryFrom?: number; /** 除勢力更迭外支援的主題 */ topics?: TopicT[]; /** 沒有勢力統治的格子怎麼稱呼（預設「沒有人管理」） */ unowned?: string; /** 圖例數格子的單位（預設「郡」） */ unitNoun?: string; /** 沒有土地的勢力不插旗、不列在圖例（歐洲小國興滅頻繁；中國要顯示「寄居」所以不設） */ landOnly?: boolean; generated: string };
  eras: (EraT & { t: number; t1?: number })[];
  places: PlaceT[];
  polities: (PolityT & { t0: number; t1: number; identitiesT: { name: string; flag: string; t0: number }[]; capitalsT: { place: string; t0: number; t1: number }[]; leadersT: { name: string; title?: string; t0: number; t1: number }[] })[];
  /** 依時間排序 */
  territory: { t: number; unit: string; owner: string | string[] | null; event?: string }[];
  /** yearOnly：月份不明，畫面只顯示年份（about＝連年份也是約略的，前面加「約」） */
  /** polities：和哪些勢力有關（點勢力一覽篩選用），編譯時算出，見 tools/build-data.ts 的 relatedPolities */
  events: (EventT & { t0: number; t1: number; polities: string[]; yearOnly?: 'about' | 'exact'; routesT: (RouteT & { t0: number; t1: number; coords: [number, number][] })[] })[];
  tracks: (TrackT & { t1?: number; pointsT: { t: number; place: string }[] })[];
  decor: Decor;
  /** 考古學文化光暈（上古時代） */
  cultures?: (z.infer<typeof Culture> & { t0: number; t1: number })[];
  /** 古今海岸不同處的水域（data/geo/<單元集>-coast.yaml），只留和這條時間軸重疊的 */
  coast?: { id: string; name?: string; t0: number; t1: number; rings: [number, number][][] }[];
};

type LL = [number, number];
export type Decor = {
  mountains: { name: string; at: LL; more?: LL[]; big?: boolean }[];
  peoples: { name: string; at: LL; kid?: string }[];
  seas: { name: string; at: LL; land?: boolean }[];
  rivers: { name: string; at: LL }[];
};
