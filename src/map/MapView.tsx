import { useEffect, useMemo, useRef, useState } from 'react';
import { geoConicEqualArea, geoPath, type GeoProjection } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import { easeCubicInOut } from 'd3-ease';
import { feature, mesh, merge, neighbors } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { Defs, stripeId } from './Defs';
import { M } from '../theme';
import { smooth, partial, toPath, type XY } from './route';
import { isApprox } from '../lib/time';
import { CULTURE_KEEP_MONTHS, eventIcon, isCultureLens, type Lens } from '../lib/lens';
import { eventTopics } from '../data/schema';
import { mapBox, type Form } from '../lib/device';
import {
  ownershipAt, ownershipKey, capitalAt, identityAt, leaderAt, eventWindow, trackAt,
  isDeepTime, type Data, type EventC, type Owner, type PolityC } from '../lib/state';

type UnitProps = { id: string; name: string; zhou: string; seat: [number, number]; frontier: boolean };
/** 地形圖在 scale=1、translate=[0,0] 投影座標中的範圍（tools/build-relief.ts 產生） */
export type Relief = { x0: number; y0: number; w: number; h: number };
/** 一套單元集的幾何：郡界、底圖、地形圖範圍（檔名皆以單元集名稱開頭） */
export type Geo = { set: string; units: Topology; base: Topology; relief: Relief };

type Props = {
  data: Data;
  geo: Geo;
  t: number;
  focus?: EventC;
  follow: boolean;
  onUserMove: () => void;
  onSelectEvent: (e: EventC) => void;
  highlight?: string;
  /** 沒有篩選過的全部事件，用來決定古戰場等地點什麼時候登場 */
  allEvents: EventC[];
  /** 主題鏡頭：文化類主題調淡底圖、縮小旗幟、事件以圖示標在地點上 */
  lens?: Lens;
  /** 版面種類；手機版的圖示與文字縮小，並改用點的方式看說明 */
  form?: Form;
};

/** 手機版點地圖後顯示的說明 */
type Info = { title: string; sub?: string; text?: string };

const up = (g: { properties?: unknown }) => g.properties as UnitProps;

const isFight = (e: EventC) => e.type === 'battle' || e.type === 'siege';
const MARGIN = { top: 74, right: 24, bottom: 176, left: 24 };
/** 因某段史事才有名的地點：第一次被事件或勢力引用之前不畫 */
const LATE_KINDS = new Set(['battlefield', 'fort', 'hometown']);

export function MapView({ data, geo, t, focus, follow, onUserMove, onSelectEvent, highlight, allEvents, lens = 'power', form = 'desktop' }: Props) {
  const mobile = form !== 'desktop';
  const [info, setInfo] = useState<Info>();
  const culture = isCultureLens(lens);
  /** 接收拖曳縮放的元素：電腦版是 svg，手機版是包住各層的 div */
  const svgRef = useRef<SVGSVGElement & HTMLDivElement>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [tf, setTf] = useState<ZoomTransform>(zoomIdentity);
  // 手機版：每一格都重畫整張向量地圖太吃力。移動中只搬動、縮放已經畫好的底圖（顯示晶片很快），停下來才重畫清楚。
  // rest＝上次停下來時的位置，決定要標哪些文字、插哪些旗；drawn＝底圖是照哪個位置畫的。電腦版兩者都等於 tf。
  const [restM, setRest] = useState<ZoomTransform>(zoomIdentity);
  const [drawnM, setDrawn] = useState<ZoomTransform>(zoomIdentity);
  const [hover, setHover] = useState<{ x: number; y: number; unit: UnitProps } | null>(null);
  const zoomRef = useRef<ZoomBehavior<Element, unknown>>();
  const autoMove = useRef(false);
  const archaeology = data.meta.mode === 'archaeology';
  // 上古時代（考古模式或有考古文化光暈）：遺址依 exists 自己出現；其他時代的遺址照 tier 顯示、被事件引用後才出現
  const ancient = archaeology || (data.cultures ?? []).some((c) => c.kind === 'archaeology');
  // 上古時代：territoryFrom 之前不畫版圖；之後版圖在約 50 年間慢慢浮現
  const tFrom = data.meta.territoryFrom;
  const showUnits = !archaeology || (tFrom !== undefined && t >= tFrom);
  const unitFade = archaeology && tFrom !== undefined ? Math.max(0, Math.min(1, (t - tFrom) / 600)) : 1;
  // 只知道約略年代的時段：版圖畫淡、邊界柔化，表示「大概在這裡」
  const fuzzy = isApprox(data.meta, t);

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ── 靜態幾何 ──
  const unitsObj = geo.units.objects.units as GeometryCollection<UnitProps>;
  const unitFeatures = useMemo(() => (feature(geo.units, unitsObj) as unknown as GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, UnitProps>).features, [geo]);
  const unitNeighbors = useMemo(() => neighbors(unitsObj.geometries as never), [geo]);
  const base = useMemo(() => ({
    land: feature(geo.base, geo.base.objects.land) as unknown as GeoJSON.Feature,
    lakes: feature(geo.base, geo.base.objects.lakes) as unknown as GeoJSON.FeatureCollection,
    rivers: feature(geo.base, geo.base.objects.rivers) as unknown as GeoJSON.FeatureCollection<GeoJSON.Geometry, { rank: number }>,
  }), [geo]);

  // 投影與預設視野由單元集的 map: 設定決定（邊郡可拖曳查看）
  const { parallels, center, view: [vx0, vy0, vx1, vy1] } = data.meta.map;
  const box = mapBox(form, size.w, size.h);
  const projection: GeoProjection = useMemo(() => geoConicEqualArea().parallels(parallels).rotate([-center, 0]).fitExtent(
    mobile ? [[box.x0, box.y0], [box.x1, box.y1]] : [[MARGIN.left + 200, MARGIN.top], [size.w - MARGIN.right - 40, size.h - MARGIN.bottom]],
    { type: 'MultiPoint', coordinates: [[vx0, vy0], [vx1, vy1], [vx0, vy1], [vx1, vy0]] } as GeoJSON.MultiPoint,
  ), [size, form, parallels[0], parallels[1], center, vx0, vy0, vx1, vy1]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const relief = useMemo(() => {
    const s = projection.scale(), [tx, ty] = projection.translate(), r = geo.relief;
    return { x: tx + s * r.x0, y: ty + s * r.y0, width: s * r.w, height: s * r.h };
  }, [projection, geo]);
  const P = (c: [number, number]): XY => projection(c) as XY;
  const S = (c: [number, number]): XY => { const p = P(c); return [tf.applyX(p[0]), tf.applyY(p[1])]; };
  const rest = mobile ? restM : tf, drawn = mobile ? drawnM : tf;
  /** 排版時的螢幕座標（文字避讓用） */
  const SR = (c: [number, number]): XY => { const p = P(c); return [rest.applyX(p[0]), rest.applyY(p[1])]; };
  /** 排版算好的位置 → 移動中的位置；p 是它在地圖上的錨點（投影座標） */
  const moved = (p: XY, x: number, y: number): XY => (mobile ? [x + tf.applyX(p[0]) - rest.applyX(p[0]), y + tf.applyY(p[1]) - rest.applyY(p[1])] : [x, y]);

  const unitPaths = useMemo(() => unitFeatures.map((f) => ({ id: f.properties.id, props: f.properties, d: path(f) ?? '' })), [unitFeatures, path]);
  const staticPaths = useMemo(() => ({
    land: path(base.land) ?? '',
    lakes: path(base.lakes) ?? '',
    riversMajor: path({ type: 'FeatureCollection', features: base.rivers.features.filter((f) => f.properties.rank === 1) }) ?? '',
    riversMinor: path({ type: 'FeatureCollection', features: base.rivers.features.filter((f) => f.properties.rank > 1) }) ?? '',
    unitMesh: path(mesh(geo.units, unitsObj, (a, b) => a !== b)) ?? '',
  }), [base, path, geo]);

  // 考古學文化光暈：經緯度上的橢圓，投影後畫成柔邊色塊
  const cultureShapes = useMemo(() => (data.cultures ?? []).map((c) => {
    const a = (c.angle * Math.PI) / 180, ring: [number, number][] = [];
    for (let i = 0; i <= 48; i++) {
      const th = (i / 48) * Math.PI * 2, x = c.rx * Math.cos(th), y = c.ry * Math.sin(th);
      ring.push([c.at[0] + x * Math.cos(a) + y * Math.sin(a), c.at[1] - x * Math.sin(a) + y * Math.cos(a)]);
    }
    ring.reverse();
    return { c, d: path({ type: 'Polygon', coordinates: [ring] } as GeoJSON.Polygon) ?? '' };
  }), [data, path]);
  // 古海岸：古今海岸不同的水域（例如臺江內海），依年代出現，前後一年淡入淡出
  const coastShapes = useMemo(() => (data.coast ?? []).map((w) => ({
    w, d: path({ type: 'Polygon', coordinates: w.rings.map(clockwise) } as GeoJSON.Polygon) ?? '',
  })), [data, path]);
  const coastNow = coastShapes.map(({ w, d }) => ({ w, d, o: Math.max(0, Math.min(1, (t - w.t0) / 12 + 1, (w.t1 - t) / 12)) })).filter((x) => x.o > 0);
  const cultureFade = (c: { t0: number; t1: number }) => {
    if (t < c.t0 || t >= c.t1) return 0;
    const f = Math.min(240, (c.t1 - c.t0) * 0.15);
    return Math.min(1, (t - c.t0) / f + 0.15, (c.t1 - t) / f + 0.15);
  };

  // 州名標籤位置
  const zhouLabels = useMemo(() => {
    const groups = new Map<string, typeof unitsObj.geometries>();
    const labels = data.meta.map.labels ?? {};
    unitsObj.geometries.forEach((g) => { const z0 = up(g).zhou; const z = labels[z0] ?? z0; groups.set(z, [...(groups.get(z) ?? []), g]); });
    return [...groups].map(([z, gs]) => ({ z, c: path.centroid(merge(geo.units, gs as never)) as XY }));
  }, [geo, path, data]);

  // ── 依時間變動的狀態 ──
  const okey = ownershipKey(data, t);
  const owners = useMemo(() => ownershipAt(data, t), [okey, data]);
  const polityById = useMemo(() => new Map(data.polities.map((p) => [p.id, p])), [data]);
  const placeById = useMemo(() => new Map(data.places.map((p) => [p.id, p])), [data]);
  // 地點第一次在史實資料中登場的時刻（事件地點、路線經過、勢力據點）。
  // 古戰場、要塞、人物故鄉在登場前不畫，都城在第一次當都城前畫成一般城池，
  // 免得時間軸往前延伸時（例如東漢初年）就看到官渡、赤壁、許都。
  // 沒有被任何資料引用的地點不受影響（照常顯示）。
  const { placeSince, capitalSince } = useMemo(() => {
    const placeSince = new Map<string, number>(), capitalSince = new Map<string, number>();
    const see = (m: Map<string, number>, id: string, t0: number) => { if (!(m.get(id)! <= t0)) m.set(id, t0); };
    for (const e of allEvents) {
      const t0 = eventWindow(e).t0;
      see(placeSince, e.place, t0);
      e.routes.forEach((r) => r.path.forEach((w) => typeof w === 'string' && see(placeSince, w, t0)));
    }
    for (const p of data.polities) p.capitalsT.forEach((c) => { see(placeSince, c.place, c.t0); see(capitalSince, c.place, c.t0); });
    return { placeSince, capitalSince };
  }, [data, allEvents]);
  // landOnly（歐洲）：各期共用一份地點，很多城只當過一陣子首都。只有「現在是某個有土地的勢力的首都」才畫成都城。
  const capitalsNow = useMemo(() => {
    if (!data.meta.landOnly) return null;
    const alive = new Set([...owners.values()].flatMap((o) => o ?? []));
    return new Set(data.polities.filter((p) => alive.has(p.id)).flatMap((p) => p.capitalsT.filter((c) => t >= c.t0 && t < c.t1).map((c) => c.place)));
  }, [data, owners, Math.floor(t)]);
  /** 時刻 t 時這個地點要怎麼畫：null＝還沒登場；capital 在當上都城前降為 city */
  const placeKindAt = (p: Data['places'][number], t: number): Data['places'][number]['kind'] | null => {
    // 數萬年的史前時間軸：除了考古遺址，城鎮與港口也等到第一次有記載才畫
    if ((LATE_KINDS.has(p.kind) || (p.kind === 'site' ? !ancient : isDeepTime(data))) && t < (placeSince.get(p.id) ?? -Infinity)) return null;
    if (capitalsNow && (p.kind === 'capital' || p.kind === 'city')) return capitalsNow.has(p.id) ? 'capital' : 'city';
    if (p.kind === 'capital' && t < (capitalSince.get(p.id) ?? -Infinity)) return 'city';
    return p.kind;
  };

  const ownerKeyOf = (o: Owner | undefined) => (o === null || o === undefined ? '∅' : Array.isArray(o) ? o.slice().sort().join('+') : o);
  const factionBorder = useMemo(() => path(mesh(geo.units, unitsObj, (a, b) => {
    // 最外圈的邊：歐洲的無主格子不畫（荒原上會出現一圈圈弧線），海岸線由陸地輪廓另外畫；臺灣的格子外圈就是海岸，照畫
    if (a === b) return !data.meta.unowned || data.meta.unitSet === 'taiwan' || ownerKeyOf(owners.get((a as never as { properties: UnitProps }).properties.id)) !== '∅';
    return ownerKeyOf(owners.get((a as never as { properties: UnitProps }).properties.id)) !== ownerKeyOf(owners.get((b as never as { properties: UnitProps }).properties.id));
  })) ?? '', [owners, path, geo, data.meta]);

  const stripes = useMemo(() => {
    const s = new Map<string, [string, string]>();
    for (const o of owners.values()) if (Array.isArray(o)) {
      const a = polityById.get(o[0])?.color ?? '#ccc', b = polityById.get(o[1])?.color ?? '#ccc';
      s.set(a + b, [a, b]);
    }
    return [...s.values()];
  }, [owners, polityById]);

  const fillOf = (o: Owner | undefined) => {
    // 有 meta.unowned（例如臺灣「原住民族的土地」）時不畫斜紋，只露出底圖的地色，讓族群光暈當主角
    if (o === undefined || o === null) return data.meta.unowned ? 'transparent' : 'url(#unruled)';
    if (Array.isArray(o)) {
      const a = polityById.get(o[0])?.color ?? '#ccc', b = polityById.get(o[1])?.color ?? '#ccc';
      return `url(#${stripeId(a, b)})`;
    }
    return polityById.get(o)?.color ?? '#ccc';
  };

  // 旗幟：有根據地就插在根據地；否則插在最大一塊領土的中心
  const flags = useMemo(() => {
    const out: { p: PolityC; at: XY; guest: boolean; count: number }[] = [];
    const idx = new Map(unitsObj.geometries.map((g, i) => [up(g).id, i]));
    for (const p of data.polities) {
      if (t < p.t0 || t >= p.t1 || p.kind === 'local' || !identityAt(p, t).flag) continue;
      const mine = unitsObj.geometries.map((g, i) => (owners.get(up(g).id) === p.id ? i : -1)).filter((i) => i >= 0);
      if (!mine.length && data.meta.landOnly) continue;
      const cap = capitalAt(p, t);
      const capPlace = cap && placeById.get(cap.place);
      if (capPlace) {
        out.push({ p, at: P(capPlace.coord), guest: mine.length === 0, count: mine.length });
        continue;
      }
      if (!mine.length) continue;
      // 找最大連通塊
      const seen = new Set<number>(); let best: number[] = [];
      for (const s of mine) {
        if (seen.has(s)) continue;
        const comp: number[] = []; const stack = [s]; seen.add(s);
        while (stack.length) {
          const i = stack.pop()!; comp.push(i);
          for (const j of unitNeighbors[i]) if (!seen.has(j) && owners.get(up(unitsObj.geometries[j]).id) === p.id) { seen.add(j); stack.push(j); }
        }
        if (comp.length > best.length) best = comp;
      }
      void idx;
      out.push({ p, at: path.centroid(merge(geo.units, best.map((i) => unitsObj.geometries[i]) as never)) as XY, guest: false, count: mine.length });
    }
    return out;
  }, [okey, t >> 0, data, projection]);

  const contested = useMemo(() => {
    const list: { unit: UnitProps; owners: string[] }[] = [];
    for (const f of unitFeatures) { const o = owners.get(f.properties.id); if (Array.isArray(o)) list.push({ unit: f.properties, owners: o }); }
    return list;
  }, [owners, unitFeatures]);

  const activeEvents = useMemo(() => data.events.filter((e) => { const w = eventWindow(e); return t >= w.t0 && t < w.t1; }), [data, Math.floor(t * 4)]);
  // 文化主題的事件圖示留 CULTURE_KEEP_MONTHS 個月（縮小變淡）
  const markerEvents = useMemo(() => culture ? data.events.filter((e) => t >= e.t0 && t < e.t1 + 1 + CULTURE_KEEP_MONTHS) : [], [data, culture, Math.floor(t * 4)]);
  const activePlaceIds = useMemo(() => {
    const s = new Set<string>();
    for (const e of activeEvents) { s.add(e.place); e.routes.forEach((r) => r.path.forEach((w) => typeof w === 'string' && s.add(w))); }
    return s;
  }, [activeEvents]);

  // ── 縮放 ──
  const view = useRef(size); view.current = size;
  const drawnRef = useRef(drawnM); drawnRef.current = drawnM;
  useEffect(() => {
    const el = select<Element, unknown>(svgRef.current!);
    let settle = 0, redrawn = 0;
    const z = d3zoom<Element, unknown>().scaleExtent([0.8, 9])
      .on('zoom', (ev) => {
        setTf(ev.transform);
        if (ev.sourceEvent && !autoMove.current) { onUserMove(); setInfo(undefined); }
        // 手機版：移到底圖沒畫到的地方，先補畫一次（不要太頻繁）
        if (mobile && performance.now() - redrawn > 300 && !covers(drawnRef.current, ev.transform, view.current)) { redrawn = performance.now(); setDrawn(ev.transform); }
      });
    if (mobile) z
      .on('start', () => window.clearTimeout(settle))
      .on('end', (ev) => { window.clearTimeout(settle); settle = window.setTimeout(() => { setRest(ev.transform); setDrawn(ev.transform); }, 100); });
    zoomRef.current = z;
    el.call(z).on('dblclick.zoom', null);
    // 換版面時接收手勢的元素也換了，從全圖開始
    setTf(zoomIdentity); setRest(zoomIdentity); setDrawn(zoomIdentity);
    return () => { window.clearTimeout(settle); el.interrupt().on('.zoom', null); };
  }, [mobile]);

  // 手機版整張圖比較小，要能放得更大；手機轉向時回到全圖
  useEffect(() => {
    zoomRef.current!.scaleExtent([0.8, mobile ? 20 : 9]);
    if (mobile && !follow) select<Element, unknown>(svgRef.current!).call(zoomRef.current!.transform, zoomIdentity);
  }, [form]);
  useEffect(() => setInfo(undefined), [mobile, focus?.id, highlight, lens]);

  // 鏡頭跟隨重大事件
  useEffect(() => {
    if (!follow || !zoomRef.current) return;
    const svg = select<Element, unknown>(svgRef.current!);
    let target = zoomIdentity;
    if (focus && focus.importance === 1) {
      const pts: XY[] = [P(placeById.get(focus.place)!.coord), ...focus.routesT.flatMap((r) => r.coords.map((c) => P(c)))];
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const minSpan = mobile ? (box.x1 - box.x0) * 0.32 : 260;
      if (x1 - x0 < minSpan) { const c = (x0 + x1) / 2; x0 = c - minSpan / 2; x1 = c + minSpan / 2; }
      if (y1 - y0 < minSpan * 0.6) { const c = (y0 + y1) / 2; y0 = c - minSpan * 0.3; y1 = c + minSpan * 0.3; }
      const availW = mobile ? box.x1 - box.x0 : size.w - MARGIN.left - 400;
      const availH = mobile ? box.y1 - box.y0 : size.h - MARGIN.top - MARGIN.bottom;
      const k = Math.min(mobile ? 4 : 3.2, Math.max(1, 0.8 * Math.min(availW / (x1 - x0), availH / (y1 - y0))));
      const cx = (mobile ? box.x0 : MARGIN.left) + availW / 2, cy = (mobile ? box.y0 : MARGIN.top) + availH / 2;
      target = zoomIdentity.translate(cx, cy).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    autoMove.current = true;
    svg.transition().duration(1400).ease(easeCubicInOut).call(zoomRef.current.transform, target)
      .on('end interrupt', () => { autoMove.current = false; });
  }, [focus?.id, follow, size, form]);

  const k = rest.k;
  const zhouShown = showUnits && !archaeology && k < (mobile ? 5 : 3.2);
  // 手機版的圖示大小（電腦版 = 1）
  const u = mobile ? 0.75 : 1;
  // 文化／族群名稱：大的光暈先放；族群名稱和已放的名稱或大區名重疊時，改放光暈內其他位置，
  // 都放不下就先不標（放大地圖後名稱分開，就會出現）。臺灣的族群光暈小而密，靠這個避免名稱疊在一起。
  const cultureLabels = (() => {
    type Box = [number, number, number, number];
    const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const box = (x: number, y: number, text: string, size: number, gap: number): Box => {
      const w = [...text].length * (size + gap) / 2;
      return [x - w, y - size, x + w, y + 5];
    };
    const taken: Box[] = zhouShown ? zhouLabels.map(({ z, c }) => box(rest.applyX(c[0]), rest.applyY(c[1]), z, mobile ? 15 : 23, mobile ? 2 : 8)) : [];
    const out: { c: (typeof cultureShapes)[number]['c']; o: number; x: number; y: number }[] = [];
    const live = cultureShapes.map(({ c }) => ({ c, o: cultureFade(c) })).filter((l) => l.o > 0).sort((a, b) => b.c.rx * b.c.ry - a.c.rx * a.c.ry);
    for (const { c, o } of live) {
      const folk = c.kind === 'people';
      const spots: [number, number][] = folk ? [[0, 0], [0, 0.45], [0, -0.45], [0.45, 0], [-0.45, 0]] : [[0, 0.62]];
      for (const [fx, fy] of spots) {
        const [x, y] = SR([c.at[0] + c.rx * fx, c.at[1] + c.ry * fy]);
        const b = mobile ? box(x, y, c.name, folk ? 13 : 15, 1) : folk ? box(x, y, c.name, 17, 2) : box(x, y, c.name, 22, 4);
        if (folk && taken.some((a) => hit(a, b))) continue;
        taken.push(b); out.push({ c, o, x, y }); break;
      }
    }
    return out;
  })();
  const placeVisible = (tier: number, id: string) => tier === 1 || (tier === 2 && k >= 1.8) || k >= 3 || activePlaceIds.has(id);

  // 旗幟避讓：太近的往上疊。landOnly（歐洲）小國太多，疊起來會插到別國去，
  // 所以大國先放，放不下的小國先不插旗（放大地圖後位置分開就會出現）；正在發生的事件的參與者優先。
  const flagPos = useMemo(() => {
    const at = (f: (typeof flags)[number]): XY => [rest.applyX(f.at[0]), rest.applyY(f.at[1])];
    if (mobile) {
      // 手機：大國和正在發生的事件先放，放不下的先不插旗（放大地圖就會出現）；名牌只在有空位時才寫
      const star = new Set(activeEvents.flatMap((e) => e.sides.map((x) => x.polity)));
      const s = u * (culture ? 0.7 : 1);
      type B = [number, number, number, number];
      const hit = (b: B, list: B[]) => list.some((q) => b[0] < q[2] && q[0] < b[2] && b[1] < q[3] && q[1] < b[3]);
      const taken: B[] = [];
      const out: ((typeof flags)[number] & { sx: number; sy: number; name?: boolean })[] = [];
      for (const f of [...flags].sort((a, b) => Number(star.has(b.p.id)) - Number(star.has(a.p.id)) || b.count - a.count)) {
        const [x, y] = at(f);
        for (const [dx, dy] of [[0, 0], [0, -14], [14, -8], [-14, -8], [0, 14]]) {
          const b: B = [x + dx - 4, y + dy - 44 * s, x + dx + 33 * s, y + dy + 6 * s];
          if (hit(b, taken)) continue;
          taken.push(b); out.push({ ...f, sx: x + dx, sy: y + dy }); break;
        }
      }
      for (const f of out) {
        const half = (leaderAt(f.p, t)?.name ?? identityAt(f.p, t).name).length * 6 + 5;
        const b: B = [f.sx - half, f.sy + 7 * s, f.sx + half, f.sy + 29 * s];
        f.name = !hit(b, taken);
        if (f.name) taken.push(b);
      }
      return out;
    }
    if (data.meta.landOnly) {
      const star = new Set(activeEvents.flatMap((e) => e.sides.map((x) => x.polity)));
      const s = culture ? 0.6 : 1;
      const taken: [number, number, number, number][] = [];
      const out: ((typeof flags)[number] & { sx: number; sy: number })[] = [];
      for (const f of [...flags].sort((a, b) => Number(star.has(b.p.id)) - Number(star.has(a.p.id)) || b.count - a.count)) {
        const [x, y] = at(f);
        const half = ((leaderAt(f.p, t)?.name ?? identityAt(f.p, t).name).length * 7 + 5) * s;
        for (const [dx, dy] of [[0, 0], [0, -20], [18, -10], [-18, -10], [0, 18]]) {
          const b: [number, number, number, number] = [x + dx - half, y + dy - 40 * s, x + dx + Math.max(half, 30 * s), y + dy + 26 * s];
          if (taken.some((q) => b[0] < q[2] && q[0] < b[2] && b[1] < q[3] && q[1] < b[3])) continue;
          taken.push(b); out.push({ ...f, sx: x + dx, sy: y + dy }); break;
        }
      }
      return out;
    }
    const placed: XY[] = [];
    return flags.map((f) => {
      let [x, y] = at(f);
      for (let tries = 0; tries < 6; tries++) {
        if (!placed.some((q) => Math.abs(q[0] - x) < 34 && Math.abs(q[1] - y) < 34)) break;
        x += 22; y -= 18;
      }
      placed.push([x, y]);
      return { ...f, sx: x, sy: y };
    });
  }, [flags, rest, activeEvents, culture, data, mobile]);

  // 標籤避讓：依重要度排序，重疊的次要標籤隱藏（圖示仍保留，除非圖示也被蓋住）
  const layout = useMemo(() => {
    type R = [number, number, number, number];
    const rects: R[] = flagPos.map((f) => [f.sx - 6 * u, f.sy - 44 * u, f.sx + 34 * u, f.sy + 30 * u] as R);
    const hit = (r: R) => rects.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    const list = data.places
      .filter((p) => (placeVisible(p.tier, p.id) || (p.kind === 'site' && ancient)) && (!p.exists?.from || t >= toMonth(p.exists.from)) && (!p.exists?.to || t < toMonth(p.exists.to)))
      .map((p) => ({ p, kind: placeKindAt(p, t) }))
      .filter((x): x is { p: Data['places'][number]; kind: NonNullable<typeof x.kind> } => x.kind !== null)
      .map((x) => ({ ...x, prio: activePlaceIds.has(x.p.id) ? 0 : x.kind === 'capital' ? 0.5 : x.p.tier }))
      .sort((a, b) => a.prio - b.prio);
    const places: { p: Data['places'][number]; kind: string; x: number; y: number; sz: number; label: boolean }[] = [];
    for (const { p, kind } of list) {
      const [x, y] = SR(p.coord);
      const sz = (kind === 'capital' ? 24 : p.tier === 1 ? 20 : 16) * u;
      const icon: R = [x - sz / 2, y - sz / 2, x + sz / 2, y + sz / 2];
      const fs = p.tier === 1 || kind === 'capital' ? (mobile ? 13 : 15) : 12;
      const lbl: R = [x + sz / 2 + 2, y - fs * 0.7, x + sz / 2 + 4 + p.name.length * fs, y + fs * 0.45];
      const active = activePlaceIds.has(p.id);
      if (!active && hit(icon)) continue;
      const label = active || !hit(lbl);
      rects.push(icon);
      if (label) rects.push(lbl);
      places.push({ p, kind, x, y, sz, label });
    }
    const units: { id: string; name: string; seat: [number, number]; x: number; y: number }[] = [];
    if (k >= (mobile ? 5 : 3.2) && showUnits && !fuzzy) for (const u of unitPaths) {
      const [x, y] = SR(u.props.seat);
      const r: R = [x - u.props.name.length * 5.5, y + 12, x + u.props.name.length * 5.5, y + 26];
      if (hit(r)) continue;
      rects.push(r);
      units.push({ id: u.id, name: u.props.name, seat: u.props.seat, x, y });
    }
    // 手機版：大區名和旗幟、地名重疊就先不寫
    const zhou = zhouLabels.map(({ z, c }) => ({ z, c, x: rest.applyX(c[0]), y: rest.applyY(c[1]) })).filter(({ z, x, y }) => {
      if (!mobile) return true;
      const w = z.length * 8.5, r: R = [x - w, y - 14, x + w, y + 4];
      if (hit(r)) return false;
      rects.push(r);
      return true;
    });
    return { places, units, zhou };
  }, [rest, flagPos, activePlaceIds, data, zhouLabels, Math.floor(t)]);

  // 手機版沒有滑鼠可以移上去：點勢力旗、地點、郡，在標題列下方顯示說明
  const tell = (x: Info) => (mobile ? (e: React.MouseEvent) => { e.stopPropagation(); setInfo(x); } : undefined);
  const tellUnit = (x: UnitProps) => {
    const o = owners.get(x.id);
    return tell({
      title: x.name, sub: x.zhou,
      text: ownerText(o, polityById, t, archaeology || (fuzzy && !data.meta.unowned), data.meta.unowned),
    });
  };

  const emperorTrack = data.tracks.find((tr) => tr.id === 'emperor');
  const emperorPlace = emperorTrack && trackAt(emperorTrack, t);

  const dk = drawn.k, over = overscan(size);
  // 隨地圖縮放的底圖：地形、版圖、河流、國界
  const baseLayer = (
        <g transform={drawn.toString()}>
          {/* 地形：海底深度 → 海紋 → 陸地高度色（以陸地輪廓裁切）*/}
          <image href={`./data/geo/${geo.set}-relief-sea.jpg`} {...relief} preserveAspectRatio="none" />
          <rect {...relief} fill="url(#waves)" />
          <path d={staticPaths.land} fill="none" stroke={M.coastGlow} strokeOpacity={0.4} strokeWidth={8 / dk} strokeLinejoin="round" />
          <clipPath id="land-clip"><path d={staticPaths.land} /></clipPath>
          <path d={staticPaths.land} fill={M.land} />
          <image href={`./data/geo/${geo.set}-relief-land.jpg`} {...relief} preserveAspectRatio="none" clipPath="url(#land-clip)" />
          {showUnits && <g filter={fuzzy ? 'url(#fuzzy-units)' : 'url(#wobble)'} opacity={unitFade}>
            {fuzzy && <filter id="fuzzy-units" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation={3.5 / dk} /></filter>}
            <g className="units">
              {unitPaths.map((u) => (
                <path key={u.id} d={u.d} fill={fillOf(owners.get(u.id))}
                  opacity={(highlight && owners.get(u.id) !== highlight ? 0.3 : fuzzy ? (u.props.frontier ? 0.4 : 0.5) : u.props.frontier ? 0.68 : 0.8) * (culture ? 0.45 : 1)}
                  onClick={tellUnit(u.props)}
                  onMouseMove={mobile ? undefined : (e) => setHover({ x: e.clientX, y: e.clientY, unit: u.props })} />
              ))}
            </g>
          </g>}
          {cultureShapes.length > 0 && (
            <g className="cultures" pointerEvents="none">
              <filter id="culture-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={10 / dk} /></filter>
              {cultureShapes.map(({ c, d }) => {
                const o = cultureFade(c);
                return o > 0 ? <path key={c.id} d={d} fill={c.color} fillOpacity={(showUnits ? 0.22 : 0.5) * o} stroke={c.color} strokeOpacity={(showUnits ? 0.6 : 0.9) * o} strokeWidth={3 / dk} strokeDasharray={`${8 / dk} ${6 / dk}`} filter="url(#culture-blur)" /> : null;
              })}
            </g>
          )}
          {coastNow.length > 0 && <g className="paleo-coast" pointerEvents="none">
            {coastNow.map(({ w, d, o }) => (
              <g key={w.id} opacity={o}>
                <clipPath id={`coast-${w.id}`}><path d={d} /></clipPath>
                <image href={`./data/geo/${geo.set}-relief-sea.jpg`} {...relief} preserveAspectRatio="none" clipPath={`url(#coast-${w.id})`} />
                <rect {...relief} fill="url(#waves)" clipPath={`url(#coast-${w.id})`} />
                <path d={d} fill="none" stroke={M.coast} strokeWidth={1.2 / dk} strokeDasharray={`${4 / dk} ${3 / dk}`} />
              </g>
            ))}
          </g>}
          {/* 地形陰影：正片疊底壓在勢力顏色上，山脊起伏透出來 */}
          <image href={`./data/geo/${geo.set}-relief-shade.jpg`} {...relief} preserveAspectRatio="none" clipPath="url(#land-clip)"
            opacity={Math.max(0.55, Math.min(1, 1.25 - dk * 0.2))} style={{ mixBlendMode: 'multiply' }} pointerEvents="none" />
          <g filter="url(#wobble)" pointerEvents="none">
            <path d={staticPaths.land} fill="none" stroke={M.coast} strokeWidth={1.4 / dk} />
            {showUnits && !fuzzy && <path d={staticPaths.unitMesh} fill="none" stroke={M.unitMesh} strokeOpacity={0.35} strokeWidth={0.8 / dk} strokeDasharray={`${3 / dk} ${3 / dk}`} />}
            <path d={staticPaths.lakes} fill={M.lake} stroke={M.lakeEdge} strokeWidth={0.8 / dk} />
            <path d={staticPaths.riversMinor} fill="none" stroke={M.riverMinor} strokeWidth={1.1 / dk} strokeLinecap="round" strokeLinejoin="round" />
            <path d={staticPaths.riversMajor} fill="none" stroke={M.river} strokeWidth={2.4 / dk} strokeLinecap="round" strokeLinejoin="round" />
            {showUnits && (fuzzy
              ? <path d={factionBorder} fill="none" stroke={M.border} strokeOpacity={0.45 * unitFade} strokeWidth={1.6 / dk} strokeDasharray={`${6 / dk} ${5 / dk}`} strokeLinejoin="round" strokeLinecap="round" />
              : <>
                <path d={factionBorder} fill="none" stroke={M.border} strokeWidth={2.8 / dk} strokeLinejoin="round" strokeLinecap="round" />
                <path d={factionBorder} fill="none" stroke={M.borderGold} strokeOpacity={0.55} strokeWidth={0.7 / dk} strokeLinejoin="round" strokeLinecap="round" />
              </>)}
          </g>
        </g>
  );
  // 螢幕座標層：文字、旗幟、路線、事件標記
  const liveLayer = (
    <>
        {/* ── 螢幕座標層（圖示不隨縮放變大）── */}
        <g className="decor" pointerEvents="none">
          {/* 山勢由地形圖呈現，這裡只標山名 */}
          {data.decor.mountains.map((m) => { const [x, y] = S(m.at); return k >= (mobile ? 3 : 1.8) || (m.big && !mobile) ? <text key={m.name} x={x} y={y + 4} className="lbl-mountain">{m.name}</text> : null; })}
          {(!mobile || k >= 2) && data.decor.rivers.map((r, i) => { const [x, y] = S(r.at); return <text key={i} x={x} y={y} className="lbl-river">{r.name}</text>; })}
          {data.decor.seas.map((s) => { const [x, y] = S(s.at); return <text key={s.name} x={x} y={y} className={s.land ? 'lbl-island' : 'lbl-sea'}>{s.name}</text>; })}
          {data.decor.peoples.map((p) => { const [x, y] = S(p.at); return <text key={p.name} x={x} y={y} className="lbl-people">{p.name}</text>; })}
          {cultureLabels.map(({ c, o, x: x0, y: y0 }) => { const [x, y] = moved(P(c.at), x0, y0); return (
            <text key={c.id} x={x} y={y} className={c.kind === 'people' ? 'lbl-culture lbl-folk' : 'lbl-culture'} opacity={Math.min(1, o + 0.2)} fill={shade(c.color, -0.45)}>{c.name}</text>
          ); })}
          {zhouShown && layout.zhou.map(({ z, c, x: x0, y: y0 }) => { const [x, y] = moved(c, x0, y0); return <text key={z} x={x} y={y} className="lbl-zhou" opacity={k < 1.6 ? 1 : 0.55}>{z}</text>; })}
          {layout.units.map((u) => { const [x, y] = moved(P(u.seat), u.x, u.y); return <text key={u.id} x={x} y={y + 22} className="lbl-unit">{u.name}</text>; })}
        </g>

        <g className="places">
          {layout.places.map(({ p, kind, x: x0, y: y0, sz, label }) => {
            const [x, y] = moved(P(p.coord), x0, y0);
            const icon = `i-${kind}`;
            return (
              <g key={p.id} transform={`translate(${x},${y})`} className={`place place-${kind}`}
                onClick={p.kid && kind === p.kind ? tell({ title: p.name, text: p.kid }) : undefined}>
                <use href={`#${icon}`} x={-sz / 2} y={-sz / 2} width={sz} height={sz} filter="url(#soft-shadow)" />
                {label && <text x={sz / 2 + 3} y={4} className={`lbl-place tier-${p.tier}`}>{p.name}</text>}
                {/* 都城在當上都城前，說明（例如「曹操把皇帝接來這裡」）還沒發生，不顯示 */}
                {p.kid && kind === p.kind && <title>{`${p.name}：${p.kid}`}</title>}
              </g>
            );
          })}
        </g>

        <Routes data={data} t={t} events={activeEvents} S={S} polityById={polityById} onlyJourney={culture} />

        <g className="contested" display={culture ? 'none' : undefined}>
          {contested.map(({ unit, owners: os }) => {
            const [x, y] = S(unit.seat);
            return (
              <g key={unit.id} transform={`translate(${x},${y - 6})`} className="clash">
                {os.slice(0, 2).map((o, i) => {
                  const p = polityById.get(o); if (!p) return null;
                  return <MiniFlag key={o} p={p} flag={identityAt(p, t).flag} x={i === 0 ? -15 : 15} lean={i === 0 ? -12 : 12} />;
                })}
                <use href="#i-swords" x={-11} y={-4} width={22} height={22} className="pulse" />
              </g>
            );
          })}
        </g>

        <g className="flags">
          {flagPos.map(({ p, at, sx, sy, guest, ...f }) => { const [x, y] = moved(at, sx, sy); return (
            <Flag key={p.id} scale={mobile ? u : undefined} name={!mobile || (f as { name?: boolean }).name}
              onClick={tell({ title: identityAt(p, t).name, sub: leaderAt(p, t)?.name, text: p.kid })} p={p} identity={identityAt(p, t)} x={x} y={y} guest={guest} leader={leaderAt(p, t)?.name ?? identityAt(p, t).name} dim={!!highlight && highlight !== p.id} small={culture} />
          ); })}
        </g>

        {emperorPlace && placeById.get(emperorPlace) && (() => {
          const [x, y] = S(placeById.get(emperorPlace)!.coord);
          return (
            <g transform={`translate(${x - 26},${y - 30})`} className="emperor">
              <use href="#i-crown" x={-11} y={-11} width={22} height={22} filter="url(#soft-shadow)" />
              <text y={20} className="lbl-emperor">皇帝</text>
              <title>漢獻帝現在在這裡</title>
            </g>
          );
        })()}

        {lens !== 'power' && <TopicMarkers events={markerEvents} t={t} S={S} placeById={placeById} lens={lens} onSelect={onSelectEvent} focusId={focus?.id} />}

        <g className="event-markers" display={lens === 'power' ? undefined : 'none'}>
          {activeEvents.filter(isFight).map((e) => {
            const pl = placeById.get(e.place); if (!pl) return null;
            const [x, y] = S(pl.coord);
            const r = (e.importance === 1 ? 17 : e.importance === 2 ? 14 : 11) * (mobile ? 0.9 : 1);
            const color = polityById.get(e.sides[0]?.polity ?? '')?.color ?? '#C0392B';
            const fade = Math.max(0, Math.min(1, eventWindow(e).t1 - t));
            return (
              <g key={e.id} transform={`translate(${x},${y - r - 10})`} className="event-marker" opacity={fade} onClick={() => onSelectEvent(e)}>
                {mobile && <circle r={24} fill="transparent" />}
                {e.importance === 1 && <circle r={r + 5} className="ring" stroke={color} />}
                <use href="#i-swords" x={-r} y={-r} width={r * 2} height={r * 2} className="pulse" filter="url(#soft-shadow)" />
                <title>{e.title}</title>
              </g>
            );
          })}
        </g>
    </>
  );
  const paperLayer = (
    <>
      <rect width={size.w} height={size.h} filter="url(#paper)" pointerEvents="none" />
      <rect width={size.w} height={size.h} fill="url(#vignette)" pointerEvents="none" />
    </>
  );

  return (
    <div className="map-wrap">
      {mobile ? (
        <div className="map map-stack" ref={svgRef} style={{ width: size.w, height: size.h }} onClick={() => setInfo(undefined)}>
          <div className="map-drawn" style={{ left: -over.x, top: -over.y, transformOrigin: `${over.x}px ${over.y}px`, transform: `translate(${tf.x - drawn.x * (tf.k / drawn.k)}px,${tf.y - drawn.y * (tf.k / drawn.k)}px) scale(${tf.k / drawn.k})` }}>
            <svg width={size.w + over.x * 2} height={size.h + over.y * 2} viewBox={`${-over.x} ${-over.y} ${size.w + over.x * 2} ${size.h + over.y * 2}`}>
              <Defs stripes={stripes} k={dk} />
              {baseLayer}
            </svg>
          </div>
          <svg className="map-live" width={size.w} height={size.h}>{liveLayer}</svg>
          <svg className="map-paper" width={size.w} height={size.h}>{paperLayer}</svg>
        </div>
      ) : (
        <svg ref={svgRef} width={size.w} height={size.h} className="map" onMouseLeave={() => setHover(null)}>
          <Defs stripes={stripes} k={dk} />
          <rect width={size.w} height={size.h} fill="url(#sea-g)" />
          {baseLayer}
          {liveLayer}
          {paperLayer}
        </svg>
      )}

      {mobile && info && (
        <div className="m-info" role="status" onClick={() => setInfo(undefined)}>
          <b>{info.title}</b>{info.sub && info.sub !== info.title && <span>（{info.sub}）</span>}
          {info.text && <div>{info.text}</div>}
        </div>
      )}
      {!mobile && hover && (
        <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 10 }}>
          <b>{hover.unit.name}</b><span>（{hover.unit.zhou}）</span>
          <div>{ownerText(owners.get(hover.unit.id), polityById, t, archaeology || (fuzzy && !data.meta.unowned), data.meta.unowned)}</div>
        </div>
      )}
    </div>
  );
}

/** 手機版底圖四周多畫的範圍（px）：移動時邊緣不會馬上露出空白 */
const overscan = (size: { w: number; h: number }) => ({ x: Math.round(size.w * 0.25), y: Math.round(size.h * 0.2) });

/** 照 drawn 畫好的底圖（含多畫的範圍）移到 now 之後，還能不能蓋滿整個畫面 */
function covers(drawn: ZoomTransform, now: ZoomTransform, size: { w: number; h: number }) {
  const r = now.k / drawn.k, o = overscan(size), dx = now.x - drawn.x * r, dy = now.y - drawn.y * r;
  return dx - o.x * r <= 0 && dy - o.y * r <= 0 && dx + (size.w + o.x) * r >= size.w && dy + (size.h + o.y) * r >= size.h;
}

function ownerText(o: Owner | undefined, polities: Map<string, PolityC>, t: number, uncertain = false, unowned?: string) {
  if (o === undefined || o === null) return uncertain ? '不清楚（還沒有可靠的證據）' : unowned ?? '沒有人管理（邊疆、外族活動區）';
  const name = (id: string) => {
    const p = polities.get(id);
    return p ? identityAt(p, t).name : id;
  };
  if (Array.isArray(o)) return `${o.map(name).join(' 和 ')} 正在爭奪`;
  return `屬於：${name(o)}`;
}

/** d3-geo 的外環要順時針（經緯度平面上的有號面積為負），否則會被當成「整個地球減去這塊」；資料檔不必在意方向 */
function clockwise(r: [number, number][]): [number, number][] {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a > 0 ? [...r].reverse() : r;
}

/** 日期字串 → 月序數（支援西元前的負數年，例如 "-1749"、"~-1299-03"） */
const toMonth = (d: string) => { const [, y, m] = /^~?(-?\d+)(?:-(\d+))?/.exec(d)!; return Number(y) * 12 + (m ? Number(m) - 1 : 0); };

function Flag({ p, identity, x, y, guest, leader, dim, small, scale = 1, name = true, onClick }: { scale?: number; name?: boolean; onClick?: (e: React.MouseEvent) => void; p: PolityC; identity: ReturnType<typeof identityAt>; x: number; y: number; guest: boolean; leader: string; dim: boolean; small?: boolean }) {
  const dark = shade(p.color, -0.5);
  const two = (identity.flag?.length ?? 0) > 1;
  return (
    <g transform={`translate(${x},${y})${scale !== 1 ? ` scale(${small ? scale * 0.7 : scale})` : small ? ' scale(0.6)' : ''}`} className={`flag ${guest ? 'guest' : ''}`} onClick={onClick} opacity={dim ? 0.35 : small ? 0.75 : 1}>
      <title>{p.kid ? `${identity.name}：${p.kid}` : identity.name}</title>
      <line x1={0} y1={6} x2={0} y2={-41} stroke={M.wood} strokeWidth={3} />
      <path d="M0 -49 L2.6 -41 H-2.6 Z" fill={M.gold} stroke={M.goldDark} strokeWidth={0.8} strokeLinejoin="round" />
      {/* 牙旗：方旗，飄揚側有牙邊 */}
      <path d="M1.5 -40 h27 l3.5 3.5 -3.5 3.5 3.5 3.5 -3.5 3.5 3.5 3.5 -3.5 3.5 3.5 3.5 -3.5 3.5 h-27 Z"
        fill={p.color} stroke={dark} strokeWidth={1.6} strokeLinejoin="round"
        strokeDasharray={guest ? '4 3' : undefined} filter="url(#soft-shadow)" />
      <rect x={4} y={-37.5} width={22} height={23} fill="none" stroke={M.cream} strokeOpacity={0.55} strokeWidth={1} />
      <text x={15} y={two ? -21.5 : -19.5} className={`flag-char ${two ? 'two' : ''}`}>{identity.flag}</text>
      {name && <g transform="translate(0, 18)">
        <rect x={-leader.length * 7 - 7} y={-11} width={leader.length * 14 + 14} height={20} rx={2} fill={M.ink} fillOpacity={0.88} stroke={M.gold} strokeOpacity={0.8} strokeWidth={1} />
        <text y={4} className="flag-name">{leader}</text>
      </g>}
    </g>
  );
}

function MiniFlag({ p, flag, x, lean }: { p: PolityC; flag?: string; x: number; lean: number }) {
  const dark = shade(p.color, -0.5);
  return (
    <g transform={`translate(${x},0) rotate(${lean})`}>
      <line x1={0} y1={8} x2={0} y2={-27} stroke={M.wood} strokeWidth={2.4} />
      <path d="M0 -31 L1.8 -26 H-1.8 Z" fill={M.gold} />
      <path d={lean < 0 ? 'M-1 -26 h-17 v17 h17 Z' : 'M1 -26 h17 v17 h-17 Z'} fill={p.color} stroke={dark} strokeWidth={1.4} />
      <text x={lean < 0 ? -9.5 : 9.5} y={-13.5} className={`flag-char small ${(flag?.length ?? 0) > 1 ? 'two' : ''}`}>{flag ?? '?'}</text>
    </g>
  );
}

function Routes({ data, t, events, S, polityById, onlyJourney }: {
  data: Data; t: number; events: EventC[]; S: (c: [number, number]) => XY; polityById: Map<string, PolityC>; onlyJourney?: boolean;
}) {
  void data;
  return (
    <g className="routes" pointerEvents="none">
      {events.flatMap((e) => e.routesT.map((r, i) => {
        if (t < r.t0 || (onlyJourney && r.kind !== 'journey')) return null;
        const span = Math.max(1, r.t1 + 1 - r.t0);
        const prog = Math.min(1, (t - r.t0) / span);
        const fadeStart = r.t1 + 1 + 0.6;
        const opacity = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) / 1.2) : 1;
        if (opacity <= 0) return null;
        const pts = smooth(r.coords.map((c) => S(c)));
        const { pts: drawn, head, angle } = partial(pts, prog);
        const p = polityById.get(r.polity);
        const color = p?.color ?? '#888';
        const light = shade(color, 0.25);
        const dash = r.kind === 'raid' ? '1 9' : r.kind === 'retreat' ? '9 7' : r.kind === 'migration' ? '14 6' : r.kind === 'journey' ? '2 8' : undefined;
        const w = r.kind === 'raid' ? 6 : 7;
        const d = toPath(drawn);
        const deg = (angle * 180) / Math.PI;
        return (
          <g key={`${e.id}-${i}`} opacity={r.kind === 'retreat' ? opacity * 0.85 : opacity}>
            <path d={d} fill="none" stroke={M.ink} strokeWidth={w + 4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} opacity={0.8} />
            <path d={d} fill="none" stroke={light} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
            {r.kind === 'naval' && <path d={d} fill="none" stroke={M.cream} strokeWidth={1.6} strokeDasharray="5 6" strokeLinecap="round" />}
            <g transform={`translate(${head[0]},${head[1]}) rotate(${deg})`}>
              <path d="M11 0 L-8 -12 L-3 0 L-8 12 Z" fill={light} stroke={M.ink} strokeWidth={2} strokeLinejoin="round" />
            </g>
            {prog < 1 && (
              <g transform={`translate(${head[0]},${head[1] - 22})`} filter="url(#soft-shadow)">
                {r.kind === 'naval'
                  ? <path d="M-11 2 h22 l-5 7 h-12 Z M0 2 V-12 L9 -1 Z" fill={color} stroke={M.ink} strokeWidth={1.6} strokeLinejoin="round" />
                  : <><rect x={-11} y={-11} width={22} height={22} rx={2} fill={color} stroke={M.ink} strokeWidth={1.6} />
                    <rect x={-8.5} y={-8.5} width={17} height={17} fill="none" stroke={M.gold} strokeOpacity={0.7} strokeWidth={0.9} />
                    <text y={5} className={`token-char ${((p && identityAt(p, t).flag?.length) ?? 0) > 1 ? 'two' : ''}`}>{(p && identityAt(p, t).flag) ?? ''}</text></>}
              </g>
            )}
            {r.label && prog > 0.3 && (() => {
              const mid = drawn[Math.floor(drawn.length / 2)];
              return <text x={mid[0]} y={mid[1] - 12} className="lbl-route">{r.label}</text>;
            })()}
          </g>
        );
      }))}
    </g>
  );
}

/**
 * 主題鏡頭的事件圖示：圓形底章＋類型圖示。剛發生（或正在進行）時大、亮、附標題；
 * 之後縮小變淡，留在地圖上一段時間，讓文化重鎮看得出來。同一地點的多個圖示稍微錯開。
 */
/**
 * 文化事件圖示的狀態：剛發生（live）時大且附標題，之後縮小變淡，keep 個月後消失。
 * 進行很久的事件（超過 keep 個月，例如延續幾十年的學宮、窯址）只在開始時出現一次，
 * 免得同一個圖示在地圖上停幾十年。
 */
function markerPhase(e: EventC, t: number, keep: number): { live: boolean; fade: number } | undefined {
  const HEAD = 2.5;                                   // 和 focusEvent 的重大事件開頭一樣長
  const long = e.t1 - e.t0 > keep;
  // 短事件：從頭到結束後都算「剛發生」；長事件只看開頭
  const live = long ? t < e.t0 + HEAD : t < e.t1 + HEAD;
  const age = Math.max(0, t - ((long ? e.t0 : e.t1) + 1));
  if (!live && age > keep) return undefined;
  return { live, fade: live ? 1 : Math.max(0.25, 0.7 * (1 - age / keep)) };
}

function TopicMarkers({ events, t, S, placeById, lens, onSelect, focusId }: {
  events: EventC[]; t: number; S: (c: [number, number]) => XY; placeById: Map<string, Data['places'][number]>;
  lens: Lens; onSelect: (e: EventC) => void; focusId?: string;
}) {
  const keep = isCultureLens(lens) ? CULTURE_KEEP_MONTHS : 1.5;
  const perPlace = new Map<string, number>();
  const items = events.map((e) => {
    const pl = placeById.get(e.place); if (!pl) return null;
    const ph = markerPhase(e, t, keep); if (!ph) return null;
    const { live, fade } = ph;
    const n = perPlace.get(e.place) ?? 0; perPlace.set(e.place, n + 1);
    return { e, pl, live, fade, n };
  }).filter((x) => x !== null);
  // 舊的先畫、新的疊在上面
  items.sort((a, b) => Number(a.live) - Number(b.live) || a.e.t0 - b.e.t0);
  return (
    <g className="topic-markers">
      {items.map(({ e, pl, live, fade, n }) => {
        const [x0, y0] = S(pl.coord);
        const off = n ? [Math.cos(n * 2.1) * 14, Math.sin(n * 2.1) * 14] : [0, 0];
        const r = (live ? (e.importance === 1 ? 16 : e.importance === 2 ? 13 : 10) : 7) * (e.id === focusId ? 1.15 : 1);
        const topic = eventTopics(e).find((tp) => tp === lens) ?? eventTopics(e)[0] ?? 'power';
        return (
          <g key={e.id} transform={`translate(${x0 + off[0]},${y0 + off[1] - (live ? r + 8 : 0)})`} opacity={fade}
            className={`topic-marker tm-${topic}${live ? ' live' : ''}`} onClick={() => onSelect(e)}>
            <circle r={r + 3} className="tm-disc" />
            <use href={`#${eventIcon(e)}`} x={-r} y={-r} width={r * 2} height={r * 2} />
            {live && e.importance <= 2 && <text y={-r - 9} className="lbl-topic">{e.title.length > 12 ? e.title.slice(0, 11) + '…' : e.title}</text>}
            <title>{e.title}</title>
          </g>
        );
      })}
    </g>
  );
}

/** 調亮/調暗顏色，amt -1..1 */
export function shade(hex: string, amt: number) {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = n.map((v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
  return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
}
