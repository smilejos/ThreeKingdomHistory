/**
 * 世界地圖底圖 → public/data/geo/world.json（TopoJSON：land、rivers）
 *   land：Natural Earth 50m 陸地（去掉南極洲）
 *   rivers：古文明的母親河（尼羅河、兩河、印度河、黃河），世界地圖上加強顯示
 *
 * 用法： bash tools/fetch-raw.sh && npm run world
 */
import fs from 'node:fs';
import path from 'node:path';
import { topology } from 'topojson-server';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { quantize } from 'topojson-client';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const RIVERS = new Set(['Nile', 'White Nile', 'Blue Nile', 'Tigris', 'Euphrates', 'Indus', 'Huang', 'Yellow']);

function main() {
  const land = read('raw/ne/ne_50m_land.geojson') as GeoJSON.FeatureCollection;
  // 去掉南極洲與小島（外環面積 < 0.4 平方度），世界地圖用不到，檔案也小很多
  land.features = land.features.filter((f) => {
    const g = f.geometry as GeoJSON.Polygon;
    if (g.type !== 'Polygon') return true;
    const ring = g.coordinates[0];
    return Math.max(...ring.map((c) => c[1])) > -60 && Math.abs(ringArea(ring)) > 0.4;
  }).map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry }));

  const rv = read('raw/ne/ne_10m_rivers_lake_centerlines.geojson') as GeoJSON.FeatureCollection<GeoJSON.Geometry, { name?: string; name_en?: string }>;
  const rivers = {
    type: 'FeatureCollection',
    features: rv.features
      .filter((f) => f.geometry && (RIVERS.has(f.properties.name ?? '') || RIVERS.has(f.properties.name_en ?? '')))
      .map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry })),
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let topo: any = topology({ land, rivers } as never, 1e4);
  topo = presimplify(topo);
  topo = quantize(simplify(topo, quantile(topo, 0.25)), 1e4);
  const out = path.join(ROOT, 'public/data/geo/world.json');
  fs.writeFileSync(out, JSON.stringify(topo));
  console.log(`wrote public/data/geo/world.json (${(fs.statSync(out).size / 1024).toFixed(0)} KB), land ${land.features.length}, rivers ${rivers.features.length}`);
}

function ringArea(r: number[][]) {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}

main();
