// 歐洲 476 年以後各期的勢力共用顏色：找出「實際相鄰卻太像」的組合，只改其中面積小的一方，讓同一個勢力在每一期都同色。
// 用法：npx tsx tools/recolor-eu.ts        只列出會改什麼
//       npx tsx tools/recolor-eu.ts --write  改寫 data/eras/*/polities.yaml 與 data/seams/eu/polities.yaml
// 先 npm run data。固定色（主要國家、羅馬帝國沿用的勢力）見 FIXED。
import fs from 'node:fs';
import yaml from 'js-yaml';
import { neighbors } from 'topojson-client';
import { themeColor } from '../src/theme';

const FIXED = ['france', 'england', 'britain', 'spain', 'castile', 'prussia', 'germany', 'austria', 'russia', 'ottoman', 'ussr', 'hre', 'italy', 'east-rome', 'frank', 'visigoth', 'sasanian', 'sweden', 'denmark', 'norway', 'netherlands', 'commonwealth', 'poland', 'hungary', 'portugal', 'ostrogoth'].map((x) => 'eu.' + x);
/** 延續關係：同一組用同一色 */
const GROUPS = [['bulgaria-first', 'bulgaria-second', 'bulgaria'], ['poland', 'poland-modern', 'congress-poland', 'warsaw-duchy'], ['lithuania', 'lithuania-modern'], ['austria', 'austria-postwar'], ['russia', 'russian-federation'], ['hungary', 'hungary-modern'], ['serbia-medieval', 'serbia'], ['yugoslavia', 'yugoslavia-fr'], ['england', 'britain'], ['germany', 'germany-west'], ['cyprus-medieval', 'cyprus'], ['navarre', 'navarre-south'], ['naples', 'naples-napoleonic'], ['iceland-commonwealth', 'iceland'], ['ireland-confederate', 'ireland'], ['finland-duchy', 'finland'], ['swiss', 'helvetic'], ['albania-league', 'albania-modern'], ['tripoli', 'libya'], ['berlin-west-sectors', 'west-berlin'], ['ionian', 'septinsular']].map((g) => g.map((x) => 'eu.' + x));
const LIMIT = 48; // build-data 的門檻是 45

const write = process.argv.includes('--write');
const rep: Record<string, string> = {};
for (const g of GROUPS) for (const x of g) rep[x] = g[0];
const R = (id: string) => rep[id] ?? id;

const eras = fs.readdirSync('public/data').filter((f) => f.endsWith('.json') && f !== 'world.json')
  .map((f) => JSON.parse(fs.readFileSync(`public/data/${f}`, 'utf8'))).filter((d) => d.polities?.some((p: any) => p.id.startsWith('eu.')));
const color: Record<string, string> = {}, size: Record<string, number> = {};
const adj = new Map<string, Set<string>>(), coexist = new Map<string, Set<string>>();
const link = (m: Map<string, Set<string>>, a: string, b: string) => { if (a !== b) { (m.get(a) ?? m.set(a, new Set()).get(a)!).add(b); (m.get(b) ?? m.set(b, new Set()).get(b)!).add(a); } };
const nbCache: Record<string, { ids: string[]; nb: number[][] }> = {};

const sharedFile = 'data/seams/eu/polities.yaml';
for (const p of (yaml.load(fs.readFileSync(sharedFile, 'utf8')) as any).polities) color[R(p.id)] ??= p.color.toUpperCase();
const legacy = new Set<string>(); // 476 年以前的時期已定稿，其勢力不改色
for (const d of eras) {
  const set = d.meta.unitSet; const old = set !== 'europe';
  const g = nbCache[set] ??= (() => { const x = JSON.parse(fs.readFileSync(`public/data/geo/${set}.json`, 'utf8')).objects.units.geometries; return { ids: x.map((u: any) => u.properties.id), nb: neighbors(x) }; })();
  for (const p of d.polities) { if (old) { legacy.add(R(p.id)); color[R(p.id)] = p.color.toUpperCase(); } else color[R(p.id)] ??= p.color.toUpperCase(); }
  if (old) continue;
  for (const a of d.polities) for (const b of d.polities) if (a.id < b.id && a.t0 < b.t1 && b.t0 < a.t1) link(coexist, R(a.id), R(b.id));
  const own = new Map<string, any>(); const idx = new Map<string, number>(g.ids.map((x, i) => [x, i])); let k = 0;
  const list = (o: any): string[] => (o == null ? [] : Array.isArray(o) ? o : [o]);
  while (k < d.territory.length) {
    const t = d.territory[k].t; const ch: string[] = [];
    while (k < d.territory.length && d.territory[k].t === t) { own.set(d.territory[k].unit, d.territory[k].owner); ch.push(d.territory[k].unit); k++; }
    for (const u of ch) for (const j of g.nb[idx.get(u)!]) for (const a of list(own.get(u))) for (const b of list(own.get(g.ids[j]))) link(adj, R(a), R(b));
    const n: Record<string, number> = {}; for (const o of own.values()) for (const a of list(o)) n[R(a)] = (n[R(a)] ?? 0) + 1; for (const [a, v] of Object.entries(n)) size[a] = Math.max(size[a] ?? 0, v);
  }
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const cache = new Map<string, number[]>(); const T = (c: string) => cache.get(c) ?? cache.set(c, rgb(themeColor(c))).get(c)!;
const dist = (a: string, b: string) => Math.hypot(...T(a).map((v, i) => v - T(b)[i]));
const hsl = (h: number, s: number, l: number) => { const a = s * Math.min(l, 1 - l); return '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('').toUpperCase(); };
const palette: string[] = [];
for (let h = 0; h < 360; h += 10) for (const s of [0.28, 0.42, 0.55]) for (const l of [0.33, 0.43, 0.53, 0.63]) { const c = hsl(h, s, l); if (Math.hypot(...T(c).map((v, i) => v - rgb('#DED0AA')[i])) > 60) palette.push(c); }

const fixed = (id: string) => FIXED.includes(id) || legacy.has(id);
const clashes = () => [...adj].flatMap(([a, s]) => [...s].filter((b) => a < b && color[a] && color[b] && dist(color[a], color[b]) < LIMIT).map((b) => [a, b] as const));
const before = { ...color };
const cost = (id: string, c: string) => { let s = dist(c, before[id]) * 0.02; for (const b of adj.get(id) ?? []) { const d = dist(c, color[b]); if (d < LIMIT + 6) s += 1000 + (LIMIT + 6 - d) * 50; } for (const b of coexist.get(id) ?? []) s += (1 + Math.min(size[b] ?? 1, 20)) * 60 / (dist(c, color[b]) + 5) ** 2 + (dist(c, color[b]) < 8 ? 2 : 0); return s; };
for (let round = 0; round < 40; round++) {
  const l = clashes(); if (!l.length) break;
  for (const [a, b] of l) { if (dist(color[a], color[b]) >= LIMIT) continue; const pick = fixed(a) ? b : fixed(b) ? a : (size[a] ?? 0) <= (size[b] ?? 0) ? a : b; if (fixed(pick)) continue; let best = color[pick], bc = cost(pick, best); for (const c of palette) { const k = cost(pick, c); if (k < bc) { bc = k; best = c; } } color[pick] = best; }
}
const changed = Object.keys(color).filter((x) => color[x] !== before[x]);
console.log(`改色 ${changed.length} 個：${changed.map((x) => `${x} ${before[x]}→${color[x]}`).join('、') || '無'}`);
const rest = clashes(); console.log(rest.length ? `仍太接近（多半是兩個固定色）：${rest.map(([a, b]) => `${a}／${b} ${Math.round(dist(color[a], color[b]))}`).join('、')}` : '沒有相鄰撞色');
if (write) {
  const files = [sharedFile, ...fs.readdirSync('data/eras').map((e) => `data/eras/${e}/polities.yaml`).filter((f) => fs.existsSync(f))];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8'); if (!/id: ["']?eu\./.test(src)) continue;
    const era = f.split('/')[2]; if (f !== sharedFile && !/unit_set: ["']?europe\b/.test(fs.readFileSync(`data/eras/${era}/meta.yaml`, 'utf8'))) continue;
    let cur = ''; const out = src.split('\n').map((l) => { const m = /(?:^|[\s{-])id: ["']?(eu\.[\w-]+)/.exec(l); if (m) cur = m[1]; return cur && color[R(cur)] && /color:/.test(l) ? l.replace(/color: ["']?#[0-9A-Fa-f]{6}["']?/, `color: "${color[R(cur)]}"`) : l; }).join('\n');
    if (out !== src) fs.writeFileSync(f, out);
  }
}
