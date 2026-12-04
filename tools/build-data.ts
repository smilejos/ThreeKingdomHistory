/**
 * 驗證並編譯史實資料 → public/data/<era>.json
 *
 *   npm run data            編譯所有時代
 *   npm run check           只驗證，不輸出
 *
 * 錯誤（error）會讓建置失敗；警告（warn）只提示，留給資料整理者判斷。
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { feature, neighbors } from 'topojson-client';
import { themeColor } from '../src/theme';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { MultiPolygon, Polygon, Position } from 'geojson';
import { z } from 'zod';
import {
  Place, Polity, TerritoryChange, Event, Culture, Era, Track, Region, Civilization, Period, Topic, DataSource, Slug, DateStr, Coord, eventTopics, toT, toYear,
  type CompiledData, type PlaceT, type WorldData,
} from '../src/data/schema';
import { unitSetMap } from './unit-sets';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHECK_ONLY = process.argv.includes('--check');
const errors: string[] = [];
const warns: string[] = [];

const load = (rel: string): unknown => yaml.load(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const files = (dir: string) =>
  fs.existsSync(path.join(ROOT, dir))
    ? fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.yaml')).sort().map((f) => `${dir}/${f}`)
    : [];

function parseList<T extends z.ZodTypeAny>(schema: T, items: unknown[], where: string): z.infer<T>[] {
  const out: z.infer<T>[] = [];
  items.forEach((it, i) => {
    const r = schema.safeParse(it);
    if (r.success) out.push(r.data);
    else {
      const id = (it as { id?: string })?.id ?? `#${i}`;
      for (const iss of r.error.issues) errors.push(`${where} ${id} ${iss.path.join('.')}: ${iss.message}`);
    }
  });
  return out;
}

function main() {
  // ── 地點（跨時代共用）──
  const places: PlaceT[] = [];
  for (const f of files('data/places')) places.push(...parseList(Place, (load(f) as { places: unknown[] }).places, f));
  const placeById = new Map(places.map((p) => [p.id, p]));
  dupCheck(places.map((p) => p.id), 'place');

  // 組合時間軸（meta.parts）引用的分段，只透過組合時間軸編譯，不單獨輸出
  const eraDirs = fs.readdirSync(path.join(ROOT, 'data/eras')).filter((d) => fs.existsSync(path.join(ROOT, `data/eras/${d}/meta.yaml`)));
  const partOf = new Map<string, string>();
  for (const d of eraDirs) for (const p of (load(`data/eras/${d}/meta.yaml`) as EraMeta).parts ?? []) {
    if (partOf.has(p)) errors.push(`data/eras/${p} 同時是 ${partOf.get(p)} 和 ${d} 的分段`);
    partOf.set(p, d);
  }
  const eraRange = new Map<string, [number, number]>();
  const eraTopics = new Map<string, z.infer<typeof Topic>[]>();
  for (const eraDir of eraDirs) {
    if (partOf.has(eraDir)) continue;
    const [t0, t1, topics] = compileEra(`data/eras/${eraDir}`, eraDir, places, placeById);
    eraRange.set(eraDir, [t0, t1]);
    if (topics) eraTopics.set(eraDir, topics);
  }
  compileWorld(eraRange, partOf, eraTopics);

  if (warns.length) console.log(`\n⚠️  ${warns.length} 個警告\n` + warns.map((w) => '  - ' + w).join('\n'));
  if (errors.length) {
    console.error(`\n❌ ${errors.length} 個錯誤\n` + errors.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  console.log('\n✅ 驗證通過');
}

type EraMeta = {
  title: string; unit_set: string; start: string; end: string; eras: unknown[];
  /** 顯示到第幾級重要度的事件（預設 3＝全部） */
  detail?: number;
  /** 地圖僅載入本時代引用的共用地點 */
  referenced_places_only?: boolean;
  /** 這個日期以前的年代都是推估：畫面只顯示「約 西元前 X 年」，不顯示月份與紀年（例如西周共和元年以前） */
  approx_until?: string;
  /** archaeology：上古時代，地圖不畫郡格版圖，改畫考古學文化光暈與遺址（cultures.yaml） */
  mode?: 'archaeology';
  /** 上古時代從這個日期起開始畫（推估的）版圖，之前只有考古光暈；版圖的初始歸屬以這個日期檢查 */
  territory_from?: string;
  /** 組合時間軸：依序列出 data/eras 底下的分段資料夾，編譯時接成一條 */
  parts?: string[];
  /** 除勢力更迭外，這個時間軸已收集資料、可以切換的主題（thought-arts、tech） */
  topics?: string[];
  /** 沒有勢力統治的格子怎麼稱呼，例如臺灣的「原住民族的土地」（預設「沒有人管理」） */
  unowned?: string;
  /** 沒有土地的勢力不插旗、不列在圖例 */
  land_only?: boolean;
  /** 勢力一覽數格子用的單位，例如臺灣用「區」（預設「郡」） */
  unit_noun?: string;
  /** 屬於哪個地區（預設 cn）；沒被引用的地點只自動載入同地區命名空間的（cn.…、tw.…） */
  region?: string;
};
type EraSource = {
  meta: EraMeta;
  /** 錯誤訊息用的位置前綴，例如 data/eras/han-end/ 或 data/eras/dong-han（組合） */
  label: string;
  polities: unknown[];
  territory: unknown[];
  events: { file: string; items: unknown[] }[];
  tracks: unknown[];
  cultures: unknown[];
};
type RawSpan = { from: string; to?: string; [k: string]: unknown };
type RawPolity = {
  id: string; name: string; flag?: string; color?: string; kind?: string; kid?: string; status?: string;
  active: { from: string; to?: string };
  leaders?: RawSpan[]; capitals?: RawSpan[]; identities?: { name: string; flag: string; from: string }[]; sources?: string[];
};

function readEraSource(dir: string): EraSource {
  const meta = load(`${dir}/meta.yaml`) as EraMeta;
  if (meta.parts) return mergeParts(dir, meta);
  const list = (rel: string, key: string) =>
    fs.existsSync(path.join(ROOT, rel)) ? ((load(rel) as Record<string, unknown[]>)?.[key] ?? []) : [];
  return {
    meta,
    label: `${dir}/`,
    polities: list(`${dir}/polities.yaml`, 'polities'),
    territory: list(`${dir}/territory.yaml`, 'changes'),
    events: files(`${dir}/events`).map((f) => ({ file: f, items: (load(f) as { events: unknown[] }).events })),
    tracks: list(`${dir}/tracks.yaml`, 'tracks'),
    cultures: list(`${dir}/cultures.yaml`, 'cultures'),
  };
}

/**
 * 組合時間軸：把幾個分段資料夾依序接起來。
 * - 分段要用同一套單元集，且時間相接（後段 start = 前段 end 的下一個月）。
 * - 年號表、版圖變更、事件、軌跡直接串接（年號重複的只留一筆）。
 * - 同 ID 的勢力合併成一個：存在時間取頭尾、在位者與據點依序串接（相鄰同名同地合併），
 *   後段名稱或旗字不同時自動加一筆 identities；名稱、說明以前段為準，顏色或種類不同會警告。
 */
function mergeParts(dir: string, meta: EraMeta): EraSource {
  const parts: EraSource[] = [];
  for (const p of meta.parts!) {
    const d = `data/eras/${p}`;
    if (!fs.existsSync(path.join(ROOT, d, 'meta.yaml'))) { errors.push(`${dir}/meta.yaml: 找不到分段 ${d}`); continue; }
    const s = readEraSource(d);
    if (s.meta.parts) { errors.push(`${dir}/meta.yaml: 分段 ${p} 本身也是組合時間軸，不能巢狀`); continue; }
    parts.push(s);
  }
  if (!parts.length) throw new Error(`${dir}: 沒有可用的分段`);
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1].meta, b = parts[i].meta;
    if (a.unit_set !== b.unit_set) errors.push(`${dir}: 分段 ${meta.parts![i]} 的單元集 ${b.unit_set} 與前段 ${a.unit_set} 不同`);
    const gap = toT(b.start) - toT(a.end);
    if (gap < 0) errors.push(`${dir}: 分段 ${meta.parts![i]} 的 start ${b.start} 早於前段 end ${a.end}`);
    else if (gap > 1) warns.push(`${dir}: 分段 ${meta.parts![i]} 與前段之間空了 ${gap - 1} 個月（${a.end} → ${b.start}）`);
  }

  const seenEra = new Set<string>();
  const eras = parts.flatMap((p) => p.meta.eras).filter((e) => {
    const { name, start, polity } = e as { name: string; start: string; polity?: string };
    const k = `${name}|${start}|${polity ?? ''}`;
    if (seenEra.has(k)) return false;
    seenEra.add(k);
    return true;
  });

  const byId = new Map<string, RawPolity>();
  const polities: RawPolity[] = [];
  const chain = (a: RawSpan[] = [], b: RawSpan[] = [], key: string) => {
    const out = a.map((x) => ({ ...x }));
    for (const x of b) {
      const prev = out[out.length - 1];
      if (prev && prev[key] === x[key]) { if (x.to) prev.to = x.to; else delete prev.to; continue; }
      out.push({ ...x });
    }
    return out;
  };
  for (const part of parts) for (const raw of part.polities as RawPolity[]) {
    const q = byId.get(raw.id);
    if (!q) { const c = structuredClone(raw); byId.set(raw.id, c); polities.push(c); continue; }
    if (raw.color && q.color && themeColor(raw.color) !== themeColor(q.color)) warns.push(`${dir}: 勢力 ${raw.id} 各分段顏色不同（${q.color} / ${raw.color}），採用前段`);
    if (raw.kind && q.kind && raw.kind !== q.kind) warns.push(`${dir}: 勢力 ${raw.id} 各分段種類不同（${q.kind} / ${raw.kind}），採用前段`);
    const ids = q.identities ?? [];
    const cur = ids.length ? ids[ids.length - 1] : { name: q.name, flag: q.flag };
    const flag = raw.flag ?? cur.flag;
    if (flag && (raw.name !== cur.name || flag !== cur.flag)) ids.push({ name: raw.name, flag, from: raw.active.from });
    q.identities = [...ids, ...(raw.identities ?? [])];
    q.active = raw.active.to ? { from: q.active.from, to: raw.active.to } : { from: q.active.from };
    q.leaders = chain(q.leaders, raw.leaders, 'name');
    q.capitals = chain(q.capitals, raw.capitals, 'place');
    q.sources = [...new Set([...(q.sources ?? []), ...(raw.sources ?? [])])];
    q.kid ??= raw.kid;
    if (raw.status === 'draft' || q.status === undefined) q.status = raw.status ?? q.status;
  }

  return {
    meta: {
      title: meta.title ?? parts[0].meta.title,
      unit_set: parts[0].meta.unit_set,
      start: parts[0].meta.start,
      end: parts[parts.length - 1].meta.end,
      eras,
      detail: meta.detail,
      referenced_places_only: meta.referenced_places_only,
      approx_until: meta.approx_until ?? parts[0].meta.approx_until,
      // 主題寫在組合時間軸的 meta.yaml；文化事件可放在任一分段的 events/
      topics: meta.topics,
    },
    label: `${dir}（組合）`,
    polities,
    territory: parts.flatMap((p) => p.territory),
    events: parts.flatMap((p) => p.events),
    tracks: parts.flatMap((p) => p.tracks),
    cultures: parts.flatMap((p) => p.cultures),
  };
}


/**
 * 歐洲資料的約定：只知道年份的事件寫 ~YYYY-07（或 ~YYYY-01），月份只是排序用的落點，畫面只顯示年份。
 * 活字印刷以前連年份也多半是推估的，保留「約」；之後多是初版、落成等確定的年份，說明裡寫「約 1485 年」之類才加「約」。
 */
function yearOnlyOf(e: z.infer<typeof Event>, t0: number): 'about' | 'exact' | undefined {
  if (!/^~-?\d+(-0[17])?$/.test(e.start)) return undefined;
  return t0 < 1453 * 12 || /約\s?\d{4}|約在|約定/.test(e.detail ?? '') ? 'about' : 'exact';
}

function compileEra(dir: string, eraId: string, allPlaces: PlaceT[], placeById: Map<string, PlaceT>): [number, number, z.infer<typeof Topic>[] | undefined] {
  const src = readEraSource(dir);
  const meta = src.meta;
  const detail = meta.detail ?? 3;
  if (![1, 2, 3].includes(detail)) errors.push(`${eraId}: meta.detail 必須是 1、2 或 3（顯示到第幾級重要度的事件）`);
  const T0 = toT(meta.start), T1 = toT(meta.end);
  const unitsDoc = load(`data/geo/${meta.unit_set}-units.yaml`) as { units: { id: string; name: string; frontier?: boolean }[] };
  const unitIds = new Set(unitsDoc.units.map((u) => u.id));
  const unitName = new Map(unitsDoc.units.map((u) => [u.id, u.name]));

  const eras = parseList(Era, meta.eras, `${dir}/meta.yaml eras`);
  const polities = parseList(Polity, src.polities, `${src.label}polities.yaml`);
  const territory = parseList(TerritoryChange, src.territory, `${src.label}territory.yaml`);
  const events = src.events.flatMap(({ file, items }) => parseList(Event, items, file));
  const tracks = parseList(Track, src.tracks, `${src.label}tracks.yaml`);
  const cultures = parseList(Culture, src.cultures, `${src.label}cultures.yaml`);
  const archaeology = meta.mode === 'archaeology';
  let eraTopicList: z.infer<typeof Topic>[] | undefined;
  if (meta.topics !== undefined) {
    const r = z.array(z.enum(['thought-arts', 'tech'])).min(1).safeParse(meta.topics);
    if (r.success) eraTopicList = r.data;
    else errors.push(`${eraId}: meta.topics 只能列 thought-arts、tech（勢力更迭一律支援，不用寫）`);
  }
  if (meta.mode !== undefined && !archaeology) errors.push(`${eraId}: meta.mode 只能是 archaeology`);

  dupCheck(polities.map((p) => p.id), 'polity');
  dupCheck(events.map((e) => e.id), 'event');
  const polityById = new Map(polities.map((p) => [p.id, p]));
  const eventIds = new Set(events.map((e) => e.id));

  const needPlace = (id: string, where: string) => { if (!placeById.has(id)) errors.push(`${where}: 找不到地點 ${id}`); };
  const needPolity = (id: string, where: string) => { if (!polityById.has(id)) errors.push(`${where}: 找不到勢力 ${id}`); };
  const safeT = (d: string | undefined, where: string, fallback: number) => {
    if (!d) return fallback;
    try { return toT(d); } catch { errors.push(`${where}: 日期錯誤 ${d}`); return fallback; }
  };

  for (const era of eras) if (era.polity) needPolity(era.polity, `era ${era.name}`);

  // ── 勢力 ──
  const politiesOut = polities.map((p) => {
    const t0 = safeT(p.active.from, p.id, T0), t1 = safeT(p.active.to, p.id, T1 + 1);
    p.capitals.forEach((c) => needPlace(c.place, `polity ${p.id} capitals`));
    const span = <X extends { from: string; to?: string }>(arr: X[]) =>
      arr.map((x, i) => ({ ...x, t0: safeT(x.from, p.id, t0), t1: safeT(x.to ?? arr[i + 1]?.from, p.id, t1) }));
    if (p.kind !== 'local' && p.kind !== 'people' && !p.flag) warns.push(`勢力 ${p.name} 沒有旗幟字`);
    return {
      ...p, t0, t1,
      identitiesT: p.identities.map(({ name, flag, from }) => ({ name, flag, t0: toT(from) })).sort((a, b) => a.t0 - b.t0),
      capitalsT: span(p.capitals).map(({ place, t0, t1 }) => ({ place, t0, t1 })),
      leadersT: span(p.leaders).map(({ name, title, t0, t1 }) => ({ name, title, t0, t1 })),
    };
  });
  // ── 版圖 ──
  const territoryOut = territory.map((c, i) => {
    const where = `territory #${i} ${c.t} ${unitName.get(c.unit) ?? c.unit}`;
    if (!unitIds.has(c.unit)) errors.push(`${where}: 找不到郡 ${c.unit}`);
    const owners = c.owner === null ? [] : Array.isArray(c.owner) ? c.owner : [c.owner];
    owners.forEach((o) => needPolity(o, where));
    if (c.event && !eventIds.has(c.event)) errors.push(`${where}: 找不到事件 ${c.event}`);
    const t = safeT(c.t, where, T0);
    for (const o of owners) {
      const p = polityById.get(o);
      if (!p) continue;
      const pt0 = toT(p.active.from), pt1 = p.active.to ? toT(p.active.to) : Infinity;
      if (t < pt0 || t >= pt1) warns.push(`${where}: ${p.name} 在此時不存在（active ${p.active.from}–${p.active.to ?? ''}）`);
    }
    return { t, unit: c.unit, owner: c.owner, event: c.event, _i: i };
  }).sort((a, b) => a.t - b.t || a._i - b._i).map(({ _i, ...rest }) => rest);

  // 每個郡在時間軸起點都要有歸屬
  const firstT = new Map<string, number>();
  for (const c of territoryOut) if (!firstT.has(c.unit)) firstT.set(c.unit, c.t);
  const TT = meta.territory_from ? toT(meta.territory_from) : T0;
  if (!archaeology || meta.territory_from) for (const u of unitsDoc.units) {
    const f = firstT.get(u.id);
    if (f === undefined || f > TT) errors.push(`郡 ${u.name}（${u.id}）在 ${meta.start} 沒有初始歸屬`);
  }
  // 同一郡同一時間重複
  const seenKey = new Set<string>();
  for (const c of territoryOut) {
    const k = `${c.unit}@${c.t}`;
    if (seenKey.has(k)) warns.push(`同一時間重複變更：${unitName.get(c.unit)} t=${c.t}（以後寫者為準）`);
    seenKey.add(k);
  }
  // 相鄰勢力顏色太接近（依郡的實際相鄰關係，逐時間檢查）
  const adj = unitAdjacency(meta.unit_set);
  const colorPairs = new Map<string, string>();
  {
    const st = new Map<string, string | string[] | null>();
    let k = 0;
    for (const t of [...new Set(territoryOut.map((c) => c.t))]) {
      while (k < territoryOut.length && territoryOut[k].t <= t) { st.set(territoryOut[k].unit, territoryOut[k].owner); k++; }
      for (const [a, b] of adj) {
        const oa = st.get(a), ob = st.get(b);
        if (typeof oa !== 'string' || typeof ob !== 'string' || oa === ob) continue;
        const pa = polityById.get(oa), pb = polityById.get(ob);
        if (!pa || !pb) continue;
        const key = [pa.id, pb.id].sort().join('|');
        if (!colorPairs.has(key) && colorDist(themeColor(pa.color), themeColor(pb.color)) < 45)
          colorPairs.set(key, `相鄰勢力顏色太接近（以畫面主題轉換後比較）：${pa.name} ${pa.color} / ${pb.name} ${pb.color}（${fmtT(t)} ${unitName.get(a)}–${unitName.get(b)}）`);
      }
    }
  }
  warns.push(...colorPairs.values());

  // 勢力結束後仍持有領地
  const state = new Map<string, string | string[] | null>();
  const checkpoints = [...new Set(territoryOut.map((c) => c.t))];
  let ci = 0;
  for (const t of checkpoints) {
    while (ci < territoryOut.length && territoryOut[ci].t <= t) { state.set(territoryOut[ci].unit, territoryOut[ci].owner); ci++; }
    for (const [unit, owner] of state) {
      const owners = owner === null ? [] : Array.isArray(owner) ? owner : [owner];
      for (const o of owners) {
        const p = polityById.get(o);
        if (p?.active.to && t >= toT(p.active.to)) {
          warns.push(`${p.name} 已於 ${p.active.to} 結束，但 ${unitName.get(unit)} 仍歸它（t=${fmtT(t)}）`);
          state.set(unit, '__reported__');
        }
      }
    }
  }

  // ── 事件 ──
  const resolveWp = (w: string | [number, number], where: string): [number, number] => {
    if (typeof w === 'string') { needPlace(w, where); return placeById.get(w)?.coord ?? [0, 0]; }
    return w;
  };
  const unitAt = unitLocator(meta.unit_set);
  const changesByEvent = new Map<string, string[]>();
  {
    const before = new Map<string, string | string[] | null>();
    for (const c of territoryOut) {
      if (c.event) changesByEvent.set(c.event, [...(changesByEvent.get(c.event) ?? []), ...[c.owner ?? []].flat(), ...[before.get(c.unit) ?? []].flat()]);
      before.set(c.unit, c.owner);
    }
  }
  /**
   * 事件和哪些勢力有關（畫面上點勢力一覽篩選事件用）：
   * 1. 事件卡上的勢力（sides）、路線所屬的勢力，加上手動指定的 related
   * 2. 都沒有：因這個事件取得或失去土地的勢力
   * 3. 還是沒有（多半是文化事件）：事件開始時統治那個地點的勢力
   */
  const relatedPolities = (e: z.infer<typeof Event>, t0: number): string[] => {
    const named = [...e.sides.flatMap((s) => s.polity ?? []), ...e.routes.map((r) => r.polity), ...(e.related ?? [])];
    if (named.length) return [...new Set(named)];
    const changed = changesByEvent.get(e.id);
    if (changed?.length) return [...new Set(changed)];
    const coord = placeById.get(e.place)?.coord;
    const unit = coord && unitAt(coord);
    if (!unit) return [];
    let owner: string | string[] | null = null;
    for (const c of territoryOut) { if (c.t > t0) break; if (c.unit === unit) owner = c.owner; }
    return [owner ?? []].flat();
  };
  const eventsOut = events.map((e) => {
    const where = `event ${e.id}`;
    needPlace(e.place, where);
    e.sides.forEach((s) => { if (s.polity) needPolity(s.polity, where); });
    e.related?.forEach((p) => needPolity(p, `${where} related`));
    if (e.winner && !e.sides.some((s) => s.name === e.winner)) needPolity(e.winner, where);
    const t0 = safeT(e.start, where, T0), t1 = safeT(e.end, where, t0);
    if (t1 < t0) errors.push(`${where}: end 早於 start`);
    if (t0 < T0 || t0 > T1) warns.push(`${where}: 在時間軸範圍外`);
    if (e.importance === 1 && e.sources.length === 0) warns.push(`${where}: 重大事件沒有出處`);
    if (e.kid.length > 90) warns.push(`${where}: 兒童說明 ${e.kid.length} 字，建議 90 字內`);
    if (eraTopicList) {
      const ts = eventTopics(e);
      if (!ts.length) warns.push(`${where}: ${e.type} 類事件要寫 topics（屬於哪個主題）`);
      for (const tp of ts) if (tp !== 'power' && !eraTopicList.includes(tp)) warns.push(`${where}: 主題 ${tp} 不在 meta.topics 裡，切換主題時看不到`);
      if (ts.some((tp) => tp !== 'power') && !e.people?.length && ['work', 'belief', 'invention', 'science', 'journey'].includes(e.type)) warns.push(`${where}: 文化類事件建議寫 people（作者、發明者、旅行者）`);
    }
    const routesT = e.routes.map((r, ri) => {
      needPolity(r.polity, `${where} route#${ri}`);
      return { ...r, t0: safeT(r.start, where, t0), t1: safeT(r.end, where, t1), coords: r.path.map((w) => resolveWp(w, `${where} route#${ri}`)) };
    });
    const yearOnly = meta.region === 'eu' ? yearOnlyOf(e, t0) : undefined;
    return { ...e, t0, t1, polities: relatedPolities(e, t0), ...(yearOnly ? { yearOnly } : {}), routesT };
  }).sort((a, b) => a.t0 - b.t0);

  const tracksOut = tracks.map((tr) => {
    tr.points.forEach((p) => needPlace(p.place, `track ${tr.id}`));
    return { ...tr, t1: tr.end ? toT(tr.end) : undefined, pointsT: tr.points.map((p) => ({ t: safeT(p.t, `track ${tr.id}`, T0), place: p.place })) };
  });

  // 共用地點預設也載入 tier 1–2；個別時代可只載入本時代用到的地點。
  const used = new Set<string>();
  eventsOut.forEach((e) => { used.add(e.place); e.routes.forEach((r) => r.path.forEach((w) => typeof w === 'string' && used.add(w))); });
  politiesOut.forEach((p) => p.capitals.forEach((c) => used.add(c.place)));
  tracksOut.forEach((t) => t.points.forEach((p) => used.add(p.place)));
  // 上古時代：考古遺址依 exists 自己出現，不必被事件引用
  // 考古遺址只在上古時代（mode: archaeology 或有考古文化光暈）自動出現，其他時代要被引用才畫
  const ancient = archaeology || cultures.some((c) => c.kind === 'archaeology');
  // 上古時代自動出現的只限 tier 1–2 的遺址；tier 3 遺址（例如唐的石窟、窯址）要被引用才畫
  // 沒被引用的地點只自動載入同地區的（東漢地圖不會冒出臺灣的地點，反之亦然）
  const sameRegion = (p: PlaceT) => p.id.startsWith(`${meta.region ?? 'cn'}.`);
  const placesOut = allPlaces.filter((p) => used.has(p.id) || (sameRegion(p) && (p.kind === 'site'
    ? ancient && p.tier <= 2
    : !meta.referenced_places_only && p.tier <= 2)));

  const decor = load(`data/geo/${meta.unit_set}-decor.yaml`) as CompiledData['decor'];
  const coast = compileCoast(meta.unit_set, T0, T1);
  let map: CompiledData['meta']['map'] = { parallels: [25, 45], center: 112, view: [101, 22.5, 124.5, 41.5] };
  try {
    const m = unitSetMap(meta.unit_set);
    map = { parallels: m.projection.parallels, center: m.projection.center, view: m.view };
    if (m.label_groups) {
      const zhous = new Set((unitsDoc.units as { zhou?: string }[]).map((u) => u.zhou));
      const labels: Record<string, string> = {};
      for (const [label, zs] of Object.entries(m.label_groups)) for (const z of zs) {
        if (!zhous.has(z)) errors.push(`${meta.unit_set}-units.yaml 的 label_groups.${label} 列了不存在的 zhou：${z}`);
        else if (labels[z]) errors.push(`${meta.unit_set}-units.yaml 的 label_groups：zhou ${z} 同時列在 ${labels[z]} 與 ${label}`);
        else labels[z] = label;
      }
      map.labels = labels;
    }
  } catch (e) { errors.push(String((e as Error).message)); }
  const out: CompiledData = {
    decor,
    meta: { title: meta.title, unitSet: meta.unit_set, map, start: T0, end: T1, detail, approxUntil: meta.approx_until ? toT(meta.approx_until) : undefined, mode: meta.mode, territoryFrom: meta.territory_from ? toT(meta.territory_from) : undefined, topics: eraTopicList, unowned: meta.unowned, unitNoun: meta.unit_noun, landOnly: meta.land_only, generated: new Date().toISOString() },
    eras: eras.map((e) => ({ ...e, t: toT(e.start), t1: e.to ? toT(e.to) : undefined })).sort((a, b) => a.t - b.t),
    places: placesOut,
    polities: politiesOut,
    territory: territoryOut,
    events: eventsOut,
    tracks: tracksOut,
    ...(coast.length ? { coast } : {}),
    ...(cultures.length ? { cultures: cultures.map((c) => ({ ...c, t0: safeT(c.from, c.id, T0), t1: safeT(c.to, c.id, T1) })) } : {}),
  };

  const st = { draft: 0, reviewed: 0 };
  [...events, ...polities].forEach((x) => st[x.status]++);
  console.log(`[${eraId}] 勢力 ${polities.length}、事件 ${events.length}、版圖變更 ${territory.length}、地點 ${placesOut.length}（審核：${st.reviewed} / 初稿：${st.draft}）`);
  if (!CHECK_ONLY && errors.length === 0) {
    const p = path.join(ROOT, `public/data/${eraId}.json`);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(out));
  }
  return [T0, T1, eraTopicList];
}

/**
 * 古海岸（data/geo/<單元集>-coast.yaml，選填）：古今海岸不同的地方（例如臺江內海），
 * 每筆是一段時間內的水域範圍；同一片水域在不同年代的大小寫成多筆。只輸出和時間軸重疊的。
 */
const CoastWater = z.object({
  id: Slug,
  name: z.string().optional(),
  from: DateStr,
  to: DateStr,
  /** 外環（經緯度）；可多個環 */
  rings: z.array(z.array(Coord).min(4)).min(1),
  conf: z.enum(['high', 'medium', 'low']).default('low'),
  sources: z.array(z.string()).default([]),
  note: z.string().optional(),
});
const coastCache = new Map<string, z.infer<typeof CoastWater>[]>();
function compileCoast(unitSet: string, T0: number, T1: number): NonNullable<CompiledData['coast']> {
  const rel = `data/geo/${unitSet}-coast.yaml`;
  if (!coastCache.has(unitSet)) {
    const raw = fs.existsSync(path.join(ROOT, rel)) ? ((load(rel) as { waters?: unknown[] })?.waters ?? []) : [];
    const list = parseList(CoastWater, raw, rel);
    dupCheck(list.map((w) => w.id), `${rel} water`);
    for (const w of list) if (toT(w.to) <= toT(w.from)) errors.push(`${rel} ${w.id}: to 要晚於 from`);
    coastCache.set(unitSet, list);
  }
  return coastCache.get(unitSet)!
    .map((w) => ({ id: w.id, name: w.name, t0: toT(w.from), t1: toT(w.to), rings: w.rings as [number, number][][] }))
    .filter((w) => w.t1 > T0 && w.t0 < T1);
}

/** 入口資料：世界地圖的地區與古文明、各地區的年代線 → public/data/world.json */
function compileWorld(eraRange: Map<string, [number, number]>, partOf: Map<string, string>, eraTopics: Map<string, z.infer<typeof Topic>[]>) {
  const regions = parseList(Region, (load('data/world/regions.yaml') as { regions: unknown[] }).regions, 'data/world/regions.yaml');
  const civs = parseList(Civilization, (load('data/world/civilizations.yaml') as { civilizations: unknown[] }).civilizations, 'data/world/civilizations.yaml');
  const sources = parseList(DataSource, (load('data/world/sources.yaml') as { sources: unknown[] }).sources, 'data/world/sources.yaml');
  dupCheck(sources.map((s) => s.id), 'source');
  dupCheck(regions.map((r) => r.id), 'region');
  dupCheck(civs.map((c) => c.id), 'civilization');
  const regionIds = new Set(regions.map((r) => r.id));

  const timelines: WorldData['timelines'] = {};
  for (const f of files('data/timelines')) {
    const rid = path.basename(f, '.yaml');
    if (!regionIds.has(rid)) errors.push(`${f}: 找不到地區 ${rid}（檔名要等於 data/world/regions.yaml 的 id）`);
    const periods = parseList(Period, (load(f) as { periods: unknown[] }).periods, f);
    dupCheck(periods.map((p) => `${rid}/${p.id}`), 'period');
    let prev = -Infinity;
    timelines[rid] = periods.map((p) => {
      const where = `${f} ${p.id}`;
      const start = toYear(p.start), end = p.end ? toYear(p.end) : undefined;
      if (end && end.y < start.y) errors.push(`${where}: end 早於 start`);
      if (start.y < prev) errors.push(`${where}: 要依開始年份排序`);
      prev = start.y;
      let from: number | undefined;
      if (p.era) {
        const range = eraRange.get(p.era);
        if (!range) errors.push(partOf.has(p.era) ? `${where}: ${p.era} 是組合時間軸 ${partOf.get(p.era)} 的分段，請改用 era: ${partOf.get(p.era)}` : `${where}: 找不到時間軸 data/eras/${p.era}`);
        else if (p.from) {
          from = toT(p.from);
          if (from < range[0] || from >= range[1]) errors.push(`${where}: from ${p.from} 不在時間軸 ${p.era} 範圍內`);
        }
      } else if (p.from) warns.push(`${where}: 有 from 但沒有 era，from 不會生效`);
      // 標示「至今」的時期，資料實際做到哪一年（並排年代線用，之後的年份不說是哪個時期）
      const until = !p.end && p.era && eraRange.has(p.era) ? Math.floor(eraRange.get(p.era)![1] / 12) : undefined;
      return { id: p.id, name: p.name, note: p.note, start, end, era: p.era, from, until, topics: p.era ? eraTopics.get(p.era) : undefined };
    });
  }

  const out: WorldData = {
    regions: regions.map((r) => ({ ...r, ready: (timelines[r.id] ?? []).some((p) => p.era) })),
    sources,
    civilizations: civs.map((c) => ({ ...c, since: toYear(c.since) })),
    timelines,
  };
  console.log(`[world] 地區 ${regions.length}（可進入 ${out.regions.filter((r) => r.ready).length}）、古文明 ${civs.length}、年代線 ${Object.keys(timelines).join('、')}`);
  if (!CHECK_ONLY && errors.length === 0) fs.writeFileSync(path.join(ROOT, 'public/data/world.json'), JSON.stringify(out));
}

/** 經緯度 → 所在的格子。海邊的城市可能落在簡化過的海岸線外，取 COAST_TOLERANCE 度以內最近的格子 */
const COAST_TOLERANCE = 0.25;
const locators = new Map<string, (c: [number, number]) => string | undefined>();
function unitLocator(unitSet: string) {
  const had = locators.get(unitSet);
  if (had) return had;
  const p = path.join(ROOT, `public/data/geo/${unitSet}.json`);
  let units: { id: string; polys: Position[][][]; box: [number, number, number, number] }[] = [];
  if (fs.existsSync(p)) {
    const topo = JSON.parse(fs.readFileSync(p, 'utf8')) as Topology;
    units = feature(topo, topo.objects.units as GeometryCollection<{ id: string }>).features.map((f) => {
      const g = f.geometry as Polygon | MultiPolygon;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of polys.flat(2)) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
      return { id: f.properties.id, polys, box };
    });
  }
  const inRing = ([px, py]: Position, r: Position[]) => {
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [x1, y1] = r[i], [x2, y2] = r[j];
      if ((y1 > py) !== (y2 > py) && px < ((x2 - x1) * (py - y1)) / (y2 - y1) + x1) hit = !hit;
    }
    return hit;
  };
  const ringDist = ([px, py]: Position, r: Position[]) => {
    const k = Math.cos((py * Math.PI) / 180);
    let best = Infinity;
    for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - px) * k, ay = r[i - 1][1] - py, bx = (r[i][0] - px) * k, by = r[i][1] - py;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const s = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + s * dx, ay + s * dy));
    }
    return best;
  };
  const cache = new Map<string, string | undefined>();
  const find = (c: [number, number]) => {
    const key = c.join();
    if (cache.has(key)) return cache.get(key);
    const near = units.filter(({ box: [x0, y0, x1, y1] }) => c[0] >= x0 - 1 && c[0] <= x1 + 1 && c[1] >= y0 - 1 && c[1] <= y1 + 1);
    let id = near.find((u) => u.polys.some(([outer, ...holes]) => inRing(c, outer) && !holes.some((h) => inRing(c, h))))?.id;
    if (!id) {
      let best = COAST_TOLERANCE;
      for (const u of near) for (const [outer] of u.polys) { const d = ringDist(c, outer); if (d < best) { best = d; id = u.id; } }
    }
    cache.set(key, id);
    return id;
  };
  locators.set(unitSet, find);
  return find;
}

function unitAdjacency(unitSet: string): [string, string][] {
  const p = path.join(ROOT, `public/data/geo/${unitSet}.json`);
  if (!fs.existsSync(p)) { warns.push(`找不到 ${unitSet} 幾何檔，略過相鄰顏色檢查（先執行 npm run geo）`); return []; }
  const topo = JSON.parse(fs.readFileSync(p, 'utf8')) as Topology;
  const geoms = (topo.objects.units as GeometryCollection<{ id: string }>).geometries;
  const nb = neighbors(geoms as never);
  const pairs: [string, string][] = [];
  nb.forEach((list, i) => list.forEach((j) => { if (i < j) pairs.push([(geoms[i].properties as { id: string }).id, (geoms[j].properties as { id: string }).id]); }));
  return pairs;
}

function dupCheck(ids: string[], kind: string) {
  const s = new Set<string>();
  for (const id of ids) { if (s.has(id)) errors.push(`重複的 ${kind} id：${id}`); s.add(id); }
}

function colorDist(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = p(a), [r2, g2, b2] = p(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function fmtT(t: number) { return `${Math.floor(t / 12)}-${String(Math.floor(t % 12) + 1).padStart(2, '0')}`; }

main();
