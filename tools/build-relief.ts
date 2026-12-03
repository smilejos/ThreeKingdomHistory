/**
 * 產生地形底圖（每套單元集各一份；範圍與投影見 data/geo/<單元集>-units.yaml 的 map:，
 * 已投影成與前端相同的 geoConicEqualArea）：
 *   public/data/geo/<單元集>-relief-land.jpg   陸地高度色（平原淺古紙 → 高山深赭）
 *   public/data/geo/<單元集>-relief-sea.jpg    海底深度色（近岸淺 → 遠洋深）
 *   public/data/geo/<單元集>-relief-shade.jpg  地形陰影（灰階，前端以 multiply 疊在勢力顏色上；白色 = 不變）
 *   public/data/geo/<單元集>-relief.json       圖片在「scale=1、translate=[0,0]」投影座標中的範圍
 *
 * 前端放置：x = translate[0] + scale * x0，寬 = scale * w（y 同理）。
 * 來源：ETOPO 2022 1 弧分（NOAA NCEI，公有領域），由 tools/fetch-raw.sh 下載到 raw/etopo；
 * map.relief_dem: 15s 的單元集在 relief_bbox 內改用 ETOPO 2022 15 弧秒（raw/etopo15）。
 * 用法： npm run relief            全部單元集
 *       npm run relief -- han140  只做指定的單元集
 */
import fs from 'node:fs';
import path from 'node:path';
import { geoConicEqualArea } from 'd3-geo';
import jpeg from 'jpeg-js';
import { fromFile } from 'geotiff';
import { ROOT, unitSetMap, unitSetsFromArgs } from './unit-sets';

const OUT = path.join(ROOT, 'public/data/geo');

// 原始格網（與 fetch-raw.sh 一致）：ETOPO 全球格網（每度 60 格）的兩塊，各分四段下載
//   lat0／lon0：起始列、欄（自南緯 90、西經 180 起算）；每塊 3840 列
type Block = { file: string; lat0: number; lon0: number; cols: number };
const ROWS = 3840;
const BLOCKS: Block[] = [
  { file: 'z', lat0: 5160, lon0: 14760, cols: 5400 }, // 經度 66–156、緯度 -4–60（東亞）
  { file: 'w', lat0: 6000, lon0: 9000, cols: 5760 }, // 經度 -30–66、緯度 10–74（歐洲、地中海、西亞）
];
// 各塊的經緯度範圍；單元集的 map.relief_bbox 必須落在某一塊內，或落在兩塊相接後的共同緯度內
const blockBox = (b: Block) => ({ w: b.lon0 / 60 - 180, e: (b.lon0 + b.cols) / 60 - 180, s: b.lat0 / 60 - 90, n: (b.lat0 + ROWS) / 60 - 90 });
/** relief_bbox 需要哪幾塊；涵蓋不到時回傳 null */
function blocksFor([w, s, e, n]: [number, number, number, number]): Block[] | null {
  const hit = BLOCKS.filter((b) => { const x = blockBox(b); return x.w < e && x.e > w; }).sort((a, b) => a.lon0 - b.lon0);
  if (!hit.length) return null;
  const boxes = hit.map(blockBox);
  const ok = boxes[0].w <= w && boxes[boxes.length - 1].e >= e
    && boxes.every((x, i) => x.s <= s && x.n >= n && (i === 0 || boxes[i - 1].e === x.w));
  return ok ? hit : null;
}
const SHADE_W = 3600; // 陰影圖寬度（像素）；色圖用一半解析度
// 地形誇張倍率：預設 7（全國尺度下山勢才看得出來），各單元集可用 map.relief_z 調整
const EARTH_R = 6371008.8;

// ── 讀 ETOPO（OPeNDAP .dods：文字 DDS + "Data:\n" + 兩個長度 + float32 big-endian）──
const demCache = new Map<string, Float32Array>();
function readDem(b: Block) {
  const hit = demCache.get(b.file);
  if (hit) return hit;
  const z = new Float32Array(ROWS * b.cols);
  for (let k = 0; k < 4; k++) {
    const buf = fs.readFileSync(path.join(ROOT, `raw/etopo/${b.file}_${k}.dods`));
    const at = buf.indexOf('\nData:\n') + 7;
    const n = buf.readUInt32BE(at);
    if (n !== 960 * b.cols) throw new Error(`${b.file}_${k}.dods 長度不符：${n}`);
    for (let i = 0; i < n; i++) z[k * 960 * b.cols + i] = buf.readFloatBE(at + 8 + i * 4);
  }
  demCache.set(b.file, z);
  return z;
}

function sampler(blocks: Block[]) {
  const parts = blocks.map((b) => ({ ...b, z: readDem(b) }));
  const first = parts[0], last = parts[parts.length - 1];
  // 相接的各塊只取共同的緯度
  const lat0 = Math.max(...parts.map((b) => b.lat0)), lat1 = Math.min(...parts.map((b) => b.lat0 + ROWS));
  const lon0 = first.lon0, lon1 = last.lon0 + last.cols;
  const at = (i: number, j: number) => {
    const b = parts.length === 1 || j < last.lon0 ? first : last;
    return b.z[(i - b.lat0) * b.cols + (j - b.lon0)];
  };
  const w = lon0 / 60 - 180 + 0.02, e = lon1 / 60 - 180 - 0.02, s = lat0 / 60 - 90 + 0.02, n = lat1 / 60 - 90 - 0.02;
  return (lon: number, lat: number) => {
    // 超出下載範圍就當作深海（陸地圖會被前端用陸地輪廓裁切，不受影響）
    if (lon < w || lon > e || lat < s || lat > n) return NaN;
    const fi = (lat + 90) * 60 - 0.5, fj = (lon + 180) * 60 - 0.5;
    const i = Math.max(lat0, Math.min(lat1 - 2, Math.floor(fi))), j = Math.max(lon0, Math.min(lon1 - 2, Math.floor(fj)));
    const di = Math.min(1, Math.max(0, fi - i)), dj = Math.min(1, Math.max(0, fj - j));
    return (at(i, j) * (1 - dj) + at(i, j + 1) * dj) * (1 - di) + (at(i + 1, j) * (1 - dj) + at(i + 1, j + 1) * dj) * di;
  };
}

// ── 15 弧秒（map.relief_dem: 15s）：ETOPO 2022 15s GeoTIFF 圖塊，每塊 15°×15°、3600×3600，
// 以左上角命名（N30E120＝北緯 15–30°、東經 120–135°），由 tools/fetch-raw.sh 下載到 raw/etopo15。
// 只讀 relief_bbox 的範圍；範圍外或缺值時退回 1 弧分。
const FINE = 240; // 每度幾格
async function fineSampler(bbox: [number, number, number, number], coarse: (lon: number, lat: number) => number) {
  const [w, s, e, n] = bbox;
  const j0 = Math.floor((w + 180) * FINE), j1 = Math.ceil((e + 180) * FINE);
  const i0 = Math.floor((90 - n) * FINE), i1 = Math.ceil((90 - s) * FINE);
  const W = j1 - j0, H = i1 - i0;
  const z = new Float32Array(W * H).fill(NaN);
  const pad = (v: number, k: number) => String(Math.abs(v)).padStart(k, '0');
  for (let top = Math.ceil(n / 15) * 15; top > s; top -= 15) for (let left = Math.floor(w / 15) * 15; left < e; left += 15) {
    const name = `${top >= 0 ? 'N' : 'S'}${pad(top, 2)}${left >= 0 ? 'E' : 'W'}${pad(left, 3)}`;
    const file = path.join(ROOT, `raw/etopo15/${name}.tif`);
    if (!fs.existsSync(file)) throw new Error(`缺少 15 弧秒地形圖塊 raw/etopo15/${name}.tif：請在 tools/fetch-raw.sh 加上這一塊再下載`);
    const ti = (90 - top) * FINE, tj = (left + 180) * FINE;
    const gi0 = Math.max(i0, ti), gi1 = Math.min(i1, ti + 3600), gj0 = Math.max(j0, tj), gj1 = Math.min(j1, tj + 3600);
    if (gi0 >= gi1 || gj0 >= gj1) continue;
    const img = await (await fromFile(file)).getImage();
    const [band] = await img.readRasters({ window: [gj0 - tj, gi0 - ti, gj1 - tj, gi1 - ti] }) as unknown as [Float32Array];
    const bw = gj1 - gj0;
    for (let i = gi0; i < gi1; i++) for (let j = gj0; j < gj1; j++) z[(i - i0) * W + (j - j0)] = band[(i - gi0) * bw + (j - gj0)];
    console.log(`  15 弧秒 ${name}：${bw}×${gi1 - gi0}`);
  }
  return (lon: number, lat: number) => {
    const fi = (90 - lat) * FINE - 0.5 - i0, fj = (lon + 180) * FINE - 0.5 - j0;
    if (fi < 0 || fj < 0 || fi > H - 1 || fj > W - 1) return coarse(lon, lat);
    const i = Math.min(H - 2, Math.floor(fi)), j = Math.min(W - 2, Math.floor(fj)), di = fi - i, dj = fj - j;
    const a = z[i * W + j], b = z[i * W + j + 1], c = z[(i + 1) * W + j], d = z[(i + 1) * W + j + 1];
    const v = (a * (1 - dj) + b * dj) * (1 - di) + (c * (1 - dj) + d * dj) * di;
    return Number.isNaN(v) ? coarse(lon, lat) : v;
  };
}

type Stop = [number, string];
const LAND: Stop[] = [
  [0, '#DED0AA'], [150, '#D9CAA1'], [400, '#D1C096'], [800, '#C8B489'],
  [1500, '#BCA57B'], [2500, '#AE966E'], [3800, '#A28B69'], [5000, '#A59273'], [6500, '#C2B7A3'],
];
const SEA: Stop[] = [
  [0, '#4B6B80'], [-40, '#42627A'], [-150, '#37566C'], [-1000, '#2A4559'], [-3000, '#1F3648'], [-6000, '#16283A'],
];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function ramp(stops: Stop[], v: number) {
  const asc = stops[0][0] < stops[1][0];
  for (let k = 0; k < stops.length - 1; k++) {
    const [v0, c0] = stops[k], [v1, c1] = stops[k + 1];
    if (asc ? v <= v1 : v >= v1) {
      const t = Math.max(0, Math.min(1, (v - v0) / (v1 - v0)));
      const a = rgb(c0), b = rgb(c1);
      return a.map((x, i) => x + (b[i] - x) * t);
    }
  }
  return rgb(stops[stops.length - 1][1]);
}

function writeJpeg(file: string, w: number, h: number, px: (x: number, y: number) => number[], quality: number) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = px(x, y), o = (y * w + x) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
  }
  fs.writeFileSync(path.join(OUT, file), jpeg.encode({ data, width: w, height: h }, quality).data);
  console.log(`  ${file} ${w}×${h} ${(fs.statSync(path.join(OUT, file)).size / 1024).toFixed(0)} KB`);
}

async function main() {
  const sets = unitSetsFromArgs();
  const cfgs = sets.map((id) => {
    const cfg = unitSetMap(id);
    const blocks = blocksFor(cfg.relief_bbox);
    if (!blocks) {
      throw new Error(`${id} 的 map.relief_bbox [${cfg.relief_bbox}] 超出 ETOPO 下載範圍（${BLOCKS.map((b) => { const x = blockBox(b); return `[${x.w}, ${x.s}, ${x.e}, ${x.n}]`; }).join('、')}）：請先擴充 tools/fetch-raw.sh 與 build-relief.ts 的 BLOCKS`);
    }
    return { id, cfg, blocks };
  });
  console.log('讀取 ETOPO…');
  for (const { id, cfg, blocks } of cfgs) {
    const sample = sampler(blocks);
    buildRelief(id, cfg, cfg.relief_dem === '15s' ? await fineSampler(cfg.relief_bbox, sample) : sample);
  }
  console.log('完成');
}

function buildRelief(set: string, cfg: ReturnType<typeof unitSetMap>, sample: (lon: number, lat: number) => number) {
  console.log(`\n── ${set} ──`);
  const b = cfg.relief_bbox;
  const REGION = { w: b[0], s: b[1], e: b[2], n: b[3] };
  const { parallels, center } = cfg.projection;
  const proj = geoConicEqualArea().parallels(parallels).rotate([-center, 0]).scale(1).translate([0, 0]).precision(0);
  // 範圍：投影區域邊界取樣
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let t = 0; t <= 1; t += 0.01) for (const [lon, lat] of [
    [REGION.w + (REGION.e - REGION.w) * t, REGION.s], [REGION.w + (REGION.e - REGION.w) * t, REGION.n],
    [REGION.w, REGION.s + (REGION.n - REGION.s) * t], [REGION.e, REGION.s + (REGION.n - REGION.s) * t],
  ]) {
    const [x, y] = proj([lon, lat])!;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const W = SHADE_W, H = Math.round((SHADE_W * (y1 - y0)) / (x1 - x0));
  const step = (x1 - x0) / W; // 每像素的投影單位（= 弧度）
  console.log(`範圍 ${x0.toFixed(4)},${y0.toFixed(4)} – ${x1.toFixed(4)},${y1.toFixed(4)}；每像素 ${(step * EARTH_R / 1000).toFixed(2)} km`);

  console.log('重投影…');
  const elev = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ll = proj.invert!([x0 + (x + 0.5) * step, y0 + (y + 0.5) * step]);
    const v = ll ? sample(ll[0], ll[1]) : NaN;
    elev[y * W + x] = Number.isNaN(v) ? -4000 : v;
  }
  const E = (x: number, y: number) => elev[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];

  // ── 地形陰影：西北光源，主光 315° 加兩道柔光 ──
  const cell = step * EARTH_R;
  const zen = (45 * Math.PI) / 180;
  const lights: [number, number][] = [[315, 0.6], [270, 0.2], [0, 0.2]];
  const flat = Math.cos(zen);
  const shadeAt = (x: number, y: number) => {
    if (E(x, y) <= 0) return 1;
    // Horn 法求坡度與坡向（陸地以外的鄰格視為海平面，避免海岸出現假崖）
    const e = (dx: number, dy: number) => Math.max(0, E(x + dx, y + dy));
    const dzdx = ((e(1, -1) + 2 * e(1, 0) + e(1, 1)) - (e(-1, -1) + 2 * e(-1, 0) + e(-1, 1))) / (8 * cell) * cfg.relief_z;
    const dzdy = ((e(-1, 1) + 2 * e(0, 1) + e(1, 1)) - (e(-1, -1) + 2 * e(0, -1) + e(1, -1))) / (8 * cell) * cfg.relief_z;
    const slope = Math.atan(Math.hypot(dzdx, dzdy));
    const aspect = Math.atan2(dzdy, -dzdx);
    let s = 0;
    for (const [azDeg, wgt] of lights) {
      const az = ((360 - azDeg + 90) % 360) * Math.PI / 180;
      s += wgt * Math.max(0, Math.cos(zen) * Math.cos(slope) + Math.sin(zen) * Math.sin(slope) * Math.cos(az - aspect));
    }
    return s / flat; // 1 = 平地
  };

  fs.mkdirSync(OUT, { recursive: true });
  console.log('輸出圖片…');
  writeJpeg(`${set}-relief-shade.jpg`, W, H, (x, y) => {
    const s = shadeAt(x, y);
    // 平地 ≈ 0.97，向光面最亮到 1，背光面最暗到 ~0.35
    const g = Math.round(255 * Math.max(0.35, Math.min(1, 0.97 + (s - 1) * 1.1)));
    return [g, g, g];
  }, 82);

  const w2 = Math.round(W / 2), h2 = Math.round(H / 2);
  const E2 = (x: number, y: number) => {
    // 半解析度：2×2 平均
    const a = E(2 * x, 2 * y), b = E(2 * x + 1, 2 * y), c = E(2 * x, 2 * y + 1), d = E(2 * x + 1, 2 * y + 1);
    return (a + b + c + d) / 4;
  };
  writeJpeg(`${set}-relief-land.jpg`, w2, h2, (x, y) => ramp(LAND, Math.max(0, E2(x, y))), 85);
  writeJpeg(`${set}-relief-sea.jpg`, w2, h2, (x, y) => ramp(SEA, Math.min(0, E2(x, y))), 85);

  fs.writeFileSync(path.join(OUT, `${set}-relief.json`), JSON.stringify({
    source: `ETOPO 2022 v1 ${cfg.relief_dem} surface (NOAA NCEI, public domain)`,
    projection: `geoConicEqualArea parallels [${parallels}] rotate [${-center},0] scale 1 translate [0,0]`,
    x0, y0, w: x1 - x0, h: y1 - y0,
  }, null, 1) + '\n');
}

main().catch((e) => { console.error(e); process.exit(1); });
