/**
 * 量一套單元集貼不貼近歷史疆界：和 Cliopatria（CC BY 4.0，raw/europe/cliopatria/cliopatria.geojson）疊合。
 * 每個年份：每格歸給占最多面積的政權，看有多少面積的顏色是對的。只是切格子的參考，不是史實依據。
 *
 * 用法： npm run score -- <單元集> --years -338,-300,117          要量的年份（史學紀年，-338 = 前 338 年）
 *                         [--box 西,南,東,北]                     只量這個範圍（預設 map.units_bbox）
 *                         [--step 18]                             取樣間距（公里）
 *                         [--owners <檔名.json>]                  把每年每格的政權寫成 JSON（當版圖初稿的參考）
 */
import fs from 'node:fs';
import path from 'node:path';
import { geoConicEqualArea } from 'd3-geo';
import { feature } from 'topojson-client';
import { ROOT, unitSetMap } from './unit-sets';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const set = args[0];
const years = opt('years')?.split(',').map(Number);
if (!set || set.startsWith('-') || !years?.length) { console.error('用法： npm run score -- <單元集> --years -338,-300 [--box w,s,e,n] [--step 18] [--owners out.json]'); process.exit(1); }

const cfg = unitSetMap(set);
const box = (opt('box')?.split(',').map(Number) ?? cfg.units_bbox) as number[];
const step = Number(opt('step') ?? 18);

type Poly = { r: number[][][]; w: number; s: number; e: number; n: number };
const polys = (g: GeoJSON.Geometry): Poly[] => (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []).map((r) => {
  let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  for (const [x, y] of r[0]) { w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y); }
  return { r, w, s, e, n };
});
const inside = (q: Poly, x: number, y: number) => {
  if (x < q.w || x > q.e || y < q.s || y > q.n) return false;
  let c = false;
  for (const g of q.r) for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const [xi, yi] = g[i], [xj, yj] = g[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const meets = (q: Poly) => q.e > box[0] && q.w < box[2] && q.n > box[1] && q.s < box[3];

const topo = JSON.parse(fs.readFileSync(path.join(ROOT, `public/data/geo/${set}.json`), 'utf8'));
const units = (feature(topo, topo.objects.units) as unknown as GeoJSON.FeatureCollection).features.map((f) => ({
  id: String(f.properties!.id), name: String(f.properties!.name), zhou: String(f.properties!.zhou), P: polys(f.geometry),
}));
const land = (JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/ne/ne_50m_land.geojson'), 'utf8')) as GeoJSON.FeatureCollection).features.flatMap((f) => polys(f.geometry)).filter(meets);

const proj = geoConicEqualArea().parallels(cfg.projection.parallels).rotate([-cfg.projection.center, 0]).scale(6371).translate([0, 0]);
let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
for (let t = 0; t <= 1; t += 0.02) for (const c of [[box[0] + (box[2] - box[0]) * t, box[1]], [box[0] + (box[2] - box[0]) * t, box[3]], [box[0], box[1] + (box[3] - box[1]) * t], [box[2], box[1] + (box[3] - box[1]) * t]] as [number, number][]) {
  const [x, y] = proj(c)!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
}
const pts: { u: number; x: number; y: number }[] = [];
for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) {
  const q = proj.invert!([x, y]);
  if (!q || q[0] < box[0] || q[0] > box[2] || q[1] < box[1] || q[1] > box[3] || !land.some((p) => inside(p, q[0], q[1]))) continue;
  pts.push({ u: units.findIndex((o) => o.P.some((p) => inside(p, q[0], q[1]))), x: q[0], y: q[1] });
}

type Rec = { name: string; from: number; to: number; area: number; P: Poly[] };
const recs: Rec[] = (JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/europe/cliopatria/cliopatria.geojson'), 'utf8')) as GeoJSON.FeatureCollection).features
  // 括號開頭的是「總稱」（例如整個神聖羅馬帝國），只用最小的政權
  .filter((f) => f.geometry && !String(f.properties!.Name).startsWith('(') && years.some((y) => f.properties!.FromYear <= y && y <= f.properties!.ToYear))
  .map((f) => ({ name: f.properties!.Name, from: f.properties!.FromYear, to: f.properties!.ToYear, area: f.properties!.Area, P: polys(f.geometry).filter(meets) }))
  .filter((r) => r.P.length);

const size = units.map((_, i) => pts.filter((p) => p.u === i).length * step * step).sort((a, b) => a - b);
console.log(`${set}：${units.length} 格，取樣 ${pts.length} 點；格面積中位 ${size[size.length >> 1]} km²；陸地上沒有格子 ${(pts.filter((p) => p.u < 0).length / pts.length * 100).toFixed(1)}%`);
const zl = new Map<string, [number, number]>(), ul = new Map<string, number>(), pl = new Map<string, number>();
const out: Record<string, Record<string, string>> = {};
let sum = 0;
for (const y of years) {
  const L = recs.filter((r) => r.from <= y && y <= r.to).sort((a, b) => a.area - b.area);
  const own = pts.map((p) => L.find((r) => r.P.some((q) => inside(q, p.x, p.y)))?.name ?? '');
  const tally = units.map(() => new Map<string, number>());
  pts.forEach((p, i) => { if (p.u >= 0) tally[p.u].set(own[i], (tally[p.u].get(own[i]) ?? 0) + 1); });
  const major = tally.map((m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '');
  let n = 0, ok = 0, none = 0;
  pts.forEach((p, i) => {
    if (!own[i]) return;
    if (p.u < 0) { none++; return; }
    n++;
    const z = zl.get(units[p.u].zhou) ?? [0, 0]; z[0]++;
    if (major[p.u] === own[i]) ok++;
    else { z[1]++; ul.set(units[p.u].name, (ul.get(units[p.u].name) ?? 0) + 1); const k = `${units[p.u].name}：${major[p.u] || '（空白）'} ← ${own[i]}`; pl.set(k, (pl.get(k) ?? 0) + 1); }
    zl.set(units[p.u].zhou, z);
  });
  const all = new Set(own.filter(Boolean)), shown = new Set(major.filter(Boolean));
  sum += ok / n;
  console.log(`${String(y).padStart(5)}  正確 ${(ok / n * 100).toFixed(1)}%　有主沒格子 ${(none / (n + none) * 100).toFixed(1)}%　政權 ${shown.size}/${all.size}　畫不出來的：${[...all].filter((a) => !shown.has(a)).slice(0, 12).join('、') || '無'}`);
  out[y] = Object.fromEntries(units.map((u, i) => [u.id, major[i]]));
}
console.log(`平均 ${(sum / years.length * 100).toFixed(1)}%`);
console.log('各區錯誤率  ' + [...zl].sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]).map(([z, [n, b]]) => `${z} ${(b / n * 100).toFixed(0)}%`).join('  '));
console.log('錯最多的格  ' + [...ul].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `${k}:${v}`).join('  '));
console.log('錯在哪裡\n  ' + [...pl].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k} ${v}`).join('\n  '));
const of = opt('owners');
if (of) { fs.writeFileSync(path.resolve(ROOT, of), JSON.stringify(out)); console.log(`已寫出 ${of}`); }
