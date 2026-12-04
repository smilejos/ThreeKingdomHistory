/**
 * 產生地圖幾何（每套單元集各一份，範圍等設定見 data/geo/<單元集>-units.yaml 的 map:）：
 *   public/data/geo/<單元集>-base.json  底圖（陸地、湖泊、河流）
 *   public/data/geo/<單元集>.json       郡國單元（TopoJSON，共用邊界）
 *
 * 郡界演算法（可替換，只要輸出同樣的 TopoJSON 物件即可）：
 *   1. 每個郡的「治所 + 屬縣」都是一個種子點
 *   2. 全部種子點做 Voronoi
 *   3. 每個 Voronoi 格只保留種子點周圍半徑 R 內的部分（邊疆因此自然呈圓弧，人煙稀少處留白）
 *   4. 依郡合併，再與陸地取交集
 *
 * 用法： npm run geo            全部單元集
 *       npm run geo -- han140  只做指定的單元集
 *   （需要 raw/ 下的原始資料：bash tools/fetch-raw.sh）
 *   map: 可調 land（陸地來源）、seed_radius（種子點半徑）、min_area（碎塊下限），見 src/data/schema.ts 的 UnitSetMap
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { Delaunay } from 'd3-delaunay';
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { topology } from 'topojson-server';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { ROOT, unitSetMap, unitSetsFromArgs } from './unit-sets';

type BBox = [number, number, number, number];
let BBOX: BBox; // Voronoi 範圍（map.units_bbox）
let LAND_BBOX: BBox; // 底圖範圍（map.base_bbox）
let KX: number; // 經度壓縮，讓 Voronoi 在 map.units_lat 附近近似等距
let RADIUS = 1.15; // 度，種子點的影響半徑（map.seed_radius）

type Pt = { coord: [number, number]; conf?: string; src?: string };
type Unit = {
  id: string; name: string; zhou: string; seat: string; anchors?: string[];
  frontier?: boolean; aliases?: { name: string; note?: string }[];
  /** 這一格種子點的影響半徑（度），省略時用 map.seed_radius；例如孤立的殖民城市要比周圍小 */
  radius?: number;
};

const readYaml = <T>(p: string) => yaml.load(fs.readFileSync(path.join(ROOT, p), 'utf8')) as T;

function circle([x, y]: [number, number], r: number, n = 28): Ring {
  const ring: Ring = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    ring.push([x + (r * Math.cos(a)) / KX, y + r * Math.sin(a)]);
  }
  return ring;
}

function bboxPolygon([x0, y0, x1, y1]: number[]): Polygon {
  return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
}

/** 陸地來源（map.land）：檔案都由 tools/fetch-raw.sh 下載到 raw/ */
const LAND_SOURCES: Record<string, () => GeoJSON.Feature[]> = {
  ne50m: () => JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/ne/ne_50m_land.geojson'), 'utf8')).features,
  ne10m: () => JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/ne/ne_10m_land.geojson'), 'utf8')).features,
  // 內政部縣市界（taiwan-atlas 轉成的 TopoJSON），合併成臺灣、澎湖、金門、馬祖等島的輪廓
  'tw-moi': () => {
    const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/tw/nation-10t.json'), 'utf8')) as Topology;
    const fc = feature(topo, topo.objects.nation) as unknown as GeoJSON.FeatureCollection;
    return fc.features;
  },
};

function polygonsInBbox(features: GeoJSON.Feature[]): Polygon[] {
  const polys: Polygon[] = [];
  for (const f of features) {
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
    if (!g) continue;
    const list = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Polygon[];
    for (const p of list) {
      const xs = p[0].map((c) => c[0]);
      const ys = p[0].map((c) => c[1]);
      if (Math.max(...xs) < LAND_BBOX[0] || Math.min(...xs) > LAND_BBOX[2] || Math.max(...ys) < LAND_BBOX[1] || Math.min(...ys) > LAND_BBOX[3]) continue;
      polys.push(p);
    }
  }
  return polys;
}

/** 點是否在多邊形（只看外環）內 */
function inRing([x, y]: [number, number], ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const ringCenter = (r: Ring): [number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};

/**
 * 依序疊加陸地來源：後面的來源取代前面來源裡「中心落在它的島上，或它的島中心落在裡面」的島塊
 * （例如 ['ne10m', 'tw-moi']：福建沿海用 Natural Earth，臺灣、金門、馬祖改用內政部的細輪廓）
 */
function landInBbox(sources: string[]): MultiPolygon {
  let polys: Polygon[] = [];
  for (const src of sources) {
    const next = polygonsInBbox(LAND_SOURCES[src]());
    if (polys.length) {
      const nextCenters = next.map((p) => ringCenter(p[0]));
      polys = polys.filter((p) => {
        const c = ringCenter(p[0]);
        return !next.some((q) => inRing(c, q[0])) && !nextCenters.some((nc) => inRing(nc, p[0]) && ringArea(p[0]) < 5);
      });
    }
    polys.push(...next);
  }
  return polygonClipping.intersection(polys, bboxPolygon(LAND_BBOX));
}

function main() {
  for (const id of unitSetsFromArgs()) buildUnitSet(id);
}

function buildUnitSet(set: string) {
  console.log(`\n── ${set} ──`);
  const cfg = unitSetMap(set);
  BBOX = cfg.units_bbox;
  LAND_BBOX = cfg.base_bbox;
  KX = Math.cos((cfg.units_lat * Math.PI) / 180);
  RADIUS = cfg.seed_radius;
  const unitsDoc = readYaml<{ units: Unit[]; blanks?: [number, number][] }>(`data/geo/${set}-units.yaml`);
  const auto = readYaml<{ points: Record<string, Pt> }>(`data/geo/${set}-points.yaml`).points;
  const manualFile = `data/geo/${set}-points-manual.yaml`;
  const manual = fs.existsSync(path.join(ROOT, manualFile)) ? readYaml<{ points: Record<string, Pt> }>(manualFile).points : {};
  const lookup = (zhou: string, raw: string): Pt | undefined => {
    for (const alt of raw.split('|')) {
      const k = `${zhou}/${alt}`;
      if (manual[k]) return manual[k];
      if (auto[k]) return auto[k];
    }
    return undefined;
  };

  // 1. 種子點
  const seeds: { unit: string; coord: [number, number]; isSeat: boolean; radius?: number }[] = [];
  const warnings: string[] = [];
  const seats: Record<string, [number, number]> = {};
  for (const u of unitsDoc.units) {
    const seat = lookup(u.zhou, u.seat);
    if (!seat) { warnings.push(`缺治所座標：${u.name} ${u.seat}`); continue; }
    seats[u.id] = seat.coord;
    seeds.push({ unit: u.id, coord: seat.coord, isSeat: true, radius: u.radius });
    for (const a of u.anchors ?? []) {
      const p = lookup(u.zhou, a);
      if (!p) { warnings.push(`略過屬縣（無座標）：${u.name} ${a}`); continue; }
      const d = Math.hypot((p.coord[0] - seat.coord[0]) * KX, p.coord[1] - seat.coord[1]);
      if (d > RADIUS * 4) warnings.push(`屬縣距治所過遠（${d.toFixed(1)}°），可能消歧義錯誤：${u.name} ${a}`);
      seeds.push({ unit: u.id, coord: p.coord, isSeat: false, radius: u.radius });
    }
  }
  // 留白點（blanks:）：沙漠、荒原的種子，擋住旁邊的格子往裡長；自己不成格，只露出地色
  for (const c of unitsDoc.blanks ?? []) seeds.push({ unit: '', coord: c, isSeat: false });
  // 同座標去重（同城不同名），避免 Voronoi 退化
  const seen = new Set<string>();
  const uniq = seeds.filter((s) => {
    const k = s.coord.join(',');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  // 2. Voronoi（在經度壓縮空間）
  const delaunay = Delaunay.from(uniq, (s) => s.coord[0] * KX, (s) => s.coord[1]);
  const vor = delaunay.voronoi([BBOX[0] * KX, BBOX[1], BBOX[2] * KX, BBOX[3]]);

  // 3. 每格 ∩ 圓，依郡收集
  const byUnit = new Map<string, Polygon[]>();
  uniq.forEach((s, i) => {
    if (!s.unit) return;
    const cell = vor.cellPolygon(i);
    if (!cell) return;
    const ring: Ring = cell.map(([x, y]) => [x / KX, y] as [number, number]);
    const r = (s.radius ?? RADIUS) * (s.isSeat ? 1.1 : 1);
    const clipped = polygonClipping.intersection([ring], [circle(s.coord, r)]);
    const arr = byUnit.get(s.unit) ?? [];
    for (const p of clipped) arr.push(p);
    byUnit.set(s.unit, arr);
  });

  // 4. 陸地
  console.log('clipping land…');
  const land = landInBbox(cfg.land);
  const unitLand = cfg.units_land ? landInBbox(cfg.units_land) : land;
  const features: GeoJSON.Feature[] = [];
  for (const u of unitsDoc.units) {
    const parts = byUnit.get(u.id);
    if (!parts?.length) continue;
    const merged = polygonClipping.union(parts[0], ...parts.slice(1));
    const onLand = polygonClipping.intersection(merged, unitLand);
    // 去掉碎片（< 0.02 平方度）
    const kept = onLand.filter((p) => Math.abs(ringArea(p[0])) > cfg.min_area);
    if (!kept.length) { warnings.push(`郡在陸地上沒有面積：${u.name}`); continue; }
    features.push({
      type: 'Feature',
      id: u.id,
      properties: { id: u.id, name: u.name, zhou: u.zhou, seat: seats[u.id], frontier: !!u.frontier },
      geometry: { type: 'MultiPolygon', coordinates: forD3(kept) },
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let unitsTopo: any = topology({ units: { type: 'FeatureCollection', features } as GeoJSON.FeatureCollection }, 1e5);
  unitsTopo = simplify(presimplify(unitsTopo), quantile(presimplify(unitsTopo), 0.35));
  write(`public/data/geo/${set}.json`, unitsTopo);

  // 5. 底圖：陸地、湖泊、河流
  const lakes = filterLakes(cfg.skip_lakes);
  const rivers = filterRivers(set);
  rivers.features.push(...manualRivers(set));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let baseTopo: any = topology({
    land: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: forD3(land) } },
    lakes,
    rivers,
  } as never, 1e5);
  baseTopo = simplify(presimplify(baseTopo), quantile(presimplify(baseTopo), 0.5));
  write(`public/data/geo/${set}-base.json`, baseTopo);

  console.log(`units: ${features.length}/${unitsDoc.units.length}, seeds: ${uniq.length}`);
  if (warnings.length) console.log('\n' + warnings.join('\n'));
}

/** polygon-clipping 輸出逆時針外環（RFC 7946），d3-geo 需要順時針外環，否則會被當成「整個地球減去這塊」 */
function forD3(mp: MultiPolygon): MultiPolygon {
  return mp.map((poly) => poly.map((ring) => ring.slice().reverse()));
}

function ringArea(r: Ring) {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}

function inBbox(g: GeoJSON.Geometry) {
  const cs: number[][] = [];
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') cs.push(c as number[]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  walk((g as GeoJSON.Polygon).coordinates);
  return cs.some(([x, y]) => x >= BBOX[0] && x <= BBOX[2] && y >= BBOX[1] && y <= BBOX[3]);
}

// 預設的河流白名單（中國）：Natural Earth 名稱 → 古名、等級（1 大河 2 支流）
// 其他地區在 data/geo/<單元集>-rivers.yaml 的 natural_earth: 自己列，會整份取代這張表
type RiverPick = { zh: string; rank: number; lonMax?: number };
const RIVERS: Record<string, RiverPick> = {
  'Huang': { zh: '河水', rank: 1 },
  'Chang Jiang': { zh: '江水', rank: 1 },
  'Yangtze': { zh: '江水', rank: 1 },
  'Jinsha': { zh: '繩水', rank: 2 },
  'Han': { zh: '沔水', rank: 2, lonMax: 118 },
  'Huai': { zh: '淮水', rank: 2 },
  'Wei': { zh: '渭水', rank: 2, lonMax: 111 },
  'Xiang': { zh: '湘水', rank: 2 },
  'Gan': { zh: '贛水', rank: 2 },
  'Yuan': { zh: '沅水', rank: 2, lonMax: 112.5 },
  'Jialing': { zh: '西漢水', rank: 2 },
  'Min': { zh: '江水', rank: 2, lonMax: 105 },
  'Xi': { zh: '鬱水', rank: 2 },
  'Liao': { zh: '遼水', rank: 2 },
  'Fen': { zh: '汾水', rank: 2 },
  'Ying': { zh: '潁水', rank: 3 },
  'Hai': { zh: '', rank: 3 },
  'Sanggan': { zh: '治水', rank: 3 },
  'Yongding': { zh: '', rank: 3 },
  'Jing': { zh: '涇水', rank: 3, lonMax: 109.5 },
  'Dadu': { zh: '沫水', rank: 3 },
  'Wu': { zh: '延江', rank: 3, lonMax: 108.5 },
  'Hong': { zh: '', rank: 3 },
  'Bei': { zh: '', rank: 3 },
  'Yu': { zh: '', rank: 3 },
  'Qiantang': { zh: '浙江', rank: 3 },
  'Fuchun': { zh: '浙江', rank: 3 },
};

type RiversDoc = {
  natural_earth?: Record<string, { name: string; rank?: number }>;
  rivers?: { name: string; rank?: number; coords: [number, number][] }[];
};
const riversDoc = (set: string): RiversDoc => {
  const rel = `data/geo/${set}-rivers.yaml`;
  return fs.existsSync(path.join(ROOT, rel)) ? readYaml<RiversDoc>(rel) ?? {} : {};
};

function filterRivers(set: string): GeoJSON.FeatureCollection {
  const own = riversDoc(set).natural_earth;
  const picks: Record<string, RiverPick> = own
    ? Object.fromEntries(Object.entries(own).map(([k, v]) => [k, { zh: v.name, rank: v.rank ?? 2 }]))
    : RIVERS;
  const found = new Set<string>();
  const gj = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/ne/ne_10m_rivers_lake_centerlines.geojson'), 'utf8'));
  const features = gj.features.filter((f: GeoJSON.Feature) => {
    const name = (f.properties as { name?: string })?.name;
    const r = name && Object.hasOwn(picks, name) ? picks[name] : undefined;
    if (!r || !f.geometry || !inBbox(f.geometry)) return false;
    if (r.lonMax) {
      const first = (f.geometry as GeoJSON.LineString).coordinates?.[0];
      const pt = Array.isArray(first?.[0]) ? (first as unknown as number[][])[0] : first;
      if (pt && pt[0] > r.lonMax) return false;
    }
    return true;
  }).map((f: GeoJSON.Feature) => {
    const name = (f.properties as { name: string }).name;
    found.add(name);
    return { type: 'Feature', properties: { name: picks[name].zh, rank: picks[name].rank }, geometry: f.geometry };
  });
  if (own) for (const k of Object.keys(own)) if (!found.has(k)) console.warn(`data/geo/${set}-rivers.yaml：Natural Earth 在這個範圍沒有河流 ${k}`);
  return { type: 'FeatureCollection', features };
}

/**
 * 手繪河道（data/geo/<單元集>-rivers.yaml，選填）：Natural Earth 沒有的河（例如臺灣各溪）。
 *   rivers: [{ name, rank: 1 大河 | 2 支流 | 3 小河, coords: [[經, 緯], …], sources }]
 * 同一個檔案的 natural_earth: { <Natural Earth 河名>: { name, rank } } 指定要用哪些現成河流（見 filterRivers）
 */
function manualRivers(set: string): GeoJSON.Feature[] {
  const rel = `data/geo/${set}-rivers.yaml`;
  return (riversDoc(set).rivers ?? []).map((r) => {
    if (!Array.isArray(r.coords) || r.coords.length < 2) throw new Error(`${rel} ${r.name}: coords 至少要兩個點`);
    return { type: 'Feature', properties: { name: r.name, rank: r.rank ?? 2 }, geometry: { type: 'LineString', coordinates: r.coords } };
  });
}

function filterLakes(skip: string[]): GeoJSON.FeatureCollection {
  const gj = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/ne/ne_10m_lakes.geojson'), 'utf8'));
  const features = gj.features.filter((f: GeoJSON.Feature) => {
    const p = f.properties as { scalerank?: number; name?: string; featurecla?: string };
    if (skip.includes(p.name ?? '') || skip.includes(p.featurecla ?? '')) return false;
    return f.geometry && inBbox(f.geometry) && (p.scalerank ?? 9) <= 4;
  }).map((f: GeoJSON.Feature) => ({ type: 'Feature', properties: {}, geometry: f.geometry }));
  return { type: 'FeatureCollection', features };
}

function write(rel: string, obj: unknown) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj));
  console.log(`wrote ${rel} (${(fs.statSync(p).size / 1024).toFixed(0)} KB)`);
}

main();
