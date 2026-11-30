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
import { neighbors } from 'topojson-client';
import { themeColor } from '../src/theme';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { z } from 'zod';
import {
  Place, Polity, TerritoryChange, Event, Era, Track, Region, Civilization, Period, toT, toYear,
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

  const eraRange = new Map<string, [number, number]>();
  for (const eraDir of fs.readdirSync(path.join(ROOT, 'data/eras'))) {
    eraRange.set(eraDir, compileEra(`data/eras/${eraDir}`, eraDir, places, placeById));
  }
  compileWorld(eraRange);

  if (warns.length) console.log(`\n⚠️  ${warns.length} 個警告\n` + warns.map((w) => '  - ' + w).join('\n'));
  if (errors.length) {
    console.error(`\n❌ ${errors.length} 個錯誤\n` + errors.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  console.log('\n✅ 驗證通過');
}

function compileEra(dir: string, eraId: string, allPlaces: PlaceT[], placeById: Map<string, PlaceT>): [number, number] {
  const meta = load(`${dir}/meta.yaml`) as {
    title: string; unit_set: string; start: string; end: string; eras: unknown[];
  };
  const T0 = toT(meta.start), T1 = toT(meta.end);
  const unitsDoc = load(`data/geo/${meta.unit_set}-units.yaml`) as { units: { id: string; name: string; frontier?: boolean }[] };
  const unitIds = new Set(unitsDoc.units.map((u) => u.id));
  const unitName = new Map(unitsDoc.units.map((u) => [u.id, u.name]));

  const eras = parseList(Era, meta.eras, `${dir}/meta.yaml eras`);
  const polities = parseList(Polity, (load(`${dir}/polities.yaml`) as { polities: unknown[] }).polities, `${dir}/polities.yaml`);
  const territory = parseList(TerritoryChange, (load(`${dir}/territory.yaml`) as { changes: unknown[] }).changes, `${dir}/territory.yaml`);
  const events = files(`${dir}/events`).flatMap((f) => parseList(Event, (load(f) as { events: unknown[] }).events, f));
  const tracks = fs.existsSync(path.join(ROOT, `${dir}/tracks.yaml`))
    ? parseList(Track, (load(`${dir}/tracks.yaml`) as { tracks: unknown[] }).tracks, `${dir}/tracks.yaml`)
    : [];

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
  for (const u of unitsDoc.units) {
    const f = firstT.get(u.id);
    if (f === undefined || f > T0) errors.push(`郡 ${u.name}（${u.id}）在 ${meta.start} 沒有初始歸屬`);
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
  const eventsOut = events.map((e) => {
    const where = `event ${e.id}`;
    needPlace(e.place, where);
    e.sides.forEach((s) => needPolity(s.polity, where));
    if (e.winner) needPolity(e.winner, where);
    const t0 = safeT(e.start, where, T0), t1 = safeT(e.end, where, t0);
    if (t1 < t0) errors.push(`${where}: end 早於 start`);
    if (t0 < T0 || t0 > T1) warns.push(`${where}: 在時間軸範圍外`);
    if (e.importance === 1 && e.sources.length === 0) warns.push(`${where}: 重大事件沒有出處`);
    if (e.kid.length > 90) warns.push(`${where}: 兒童說明 ${e.kid.length} 字，建議 90 字內`);
    const routesT = e.routes.map((r, ri) => {
      needPolity(r.polity, `${where} route#${ri}`);
      return { ...r, t0: safeT(r.start, where, t0), t1: safeT(r.end, where, t1), coords: r.path.map((w) => resolveWp(w, `${where} route#${ri}`)) };
    });
    return { ...e, t0, t1, routesT };
  }).sort((a, b) => a.t0 - b.t0);

  const tracksOut = tracks.map((tr) => {
    tr.points.forEach((p) => needPlace(p.place, `track ${tr.id}`));
    return { ...tr, t1: tr.end ? toT(tr.end) : undefined, pointsT: tr.points.map((p) => ({ t: safeT(p.t, `track ${tr.id}`, T0), place: p.place })) };
  });

  // 只輸出被使用到或 tier<=2 的地點
  const used = new Set<string>();
  eventsOut.forEach((e) => { used.add(e.place); e.routes.forEach((r) => r.path.forEach((w) => typeof w === 'string' && used.add(w))); });
  politiesOut.forEach((p) => p.capitals.forEach((c) => used.add(c.place)));
  tracksOut.forEach((t) => t.points.forEach((p) => used.add(p.place)));
  const placesOut = allPlaces.filter((p) => used.has(p.id) || p.tier <= 2);

  const decor = load(`data/geo/${meta.unit_set}-decor.yaml`) as CompiledData['decor'];
  let map: CompiledData['meta']['map'] = { parallels: [25, 45], center: 112, view: [101, 22.5, 124.5, 41.5] };
  try {
    const m = unitSetMap(meta.unit_set);
    map = { parallels: m.projection.parallels, center: m.projection.center, view: m.view };
  } catch (e) { errors.push(String((e as Error).message)); }
  const out: CompiledData = {
    decor,
    meta: { title: meta.title, unitSet: meta.unit_set, map, start: T0, end: T1, generated: new Date().toISOString() },
    eras: eras.map((e) => ({ ...e, t: toT(e.start), t1: e.to ? toT(e.to) : undefined })).sort((a, b) => a.t - b.t),
    places: placesOut,
    polities: politiesOut,
    territory: territoryOut,
    events: eventsOut,
    tracks: tracksOut,
  };

  const st = { draft: 0, reviewed: 0 };
  [...events, ...polities].forEach((x) => st[x.status]++);
  console.log(`[${eraId}] 勢力 ${polities.length}、事件 ${events.length}、版圖變更 ${territory.length}、地點 ${placesOut.length}（審核：${st.reviewed} / 初稿：${st.draft}）`);
  if (!CHECK_ONLY && errors.length === 0) {
    const p = path.join(ROOT, `public/data/${eraId}.json`);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(out));
  }
  return [T0, T1];
}

/** 入口資料：世界地圖的地區與古文明、各地區的年代線 → public/data/world.json */
function compileWorld(eraRange: Map<string, [number, number]>) {
  const regions = parseList(Region, (load('data/world/regions.yaml') as { regions: unknown[] }).regions, 'data/world/regions.yaml');
  const civs = parseList(Civilization, (load('data/world/civilizations.yaml') as { civilizations: unknown[] }).civilizations, 'data/world/civilizations.yaml');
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
        if (!range) errors.push(`${where}: 找不到時間軸 data/eras/${p.era}`);
        else if (p.from) {
          from = toT(p.from);
          if (from < range[0] || from >= range[1]) errors.push(`${where}: from ${p.from} 不在時間軸 ${p.era} 範圍內`);
        }
      } else if (p.from) warns.push(`${where}: 有 from 但沒有 era，from 不會生效`);
      return { id: p.id, name: p.name, note: p.note, start, end, era: p.era, from };
    });
  }

  const out: WorldData = {
    regions: regions.map((r) => ({ ...r, ready: (timelines[r.id] ?? []).some((p) => p.era) })),
    civilizations: civs.map((c) => ({ ...c, since: toYear(c.since) })),
    timelines,
  };
  console.log(`[world] 地區 ${regions.length}（可進入 ${out.regions.filter((r) => r.ready).length}）、古文明 ${civs.length}、年代線 ${Object.keys(timelines).join('、')}`);
  if (!CHECK_ONLY && errors.length === 0) fs.writeFileSync(path.join(ROOT, 'public/data/world.json'), JSON.stringify(out));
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
