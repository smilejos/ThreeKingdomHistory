import { useEffect, useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import type { WorldData } from '../data/schema';
import { Defs } from '../map/Defs';
import { M } from '../theme';
import { href, useDocTitle } from '../lib/route';
import { yearText } from '../lib/time';
import { PARALLEL, parallelRegions } from '../lib/parallel';
import { useForm, type Form } from '../lib/device';

type XY = [number, number];
const MARGIN = { top: 96, right: 20, bottom: 20, left: 20 };

/** 世界地圖放在畫面的哪裡；手機版把大按鈕排在地圖旁邊，所以地圖只佔一部分 */
function worldBox(form: Form, w: number, h: number): [XY, XY] {
  if (form === 'landscape') return [[12, 58], [w - 330, h - 20]];
  if (form === 'portrait') return [[10, 112], [w - 10, Math.max(250, h - 360)]];
  return [[MARGIN.left, MARGIN.top], [w - MARGIN.right, h - MARGIN.bottom]];
}

/** 世界地圖：地區入口（中國、台灣、歐洲、北美洲）＋古代文明分布 */
export function WorldPage({ world }: { world: WorldData }) {
  useDocTitle('歷史地圖');
  const form = useForm(), mobile = form !== 'desktop';
  const [topo, setTopo] = useState<Topology>();
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    fetch('./data/geo/world.json').then((r) => r.json()).then(setTopo);
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const geo = useMemo(() => topo && {
    land: feature(topo, topo.objects.land) as unknown as GeoJSON.FeatureCollection,
    rivers: feature(topo, topo.objects.rivers) as unknown as GeoJSON.FeatureCollection,
  }, [topo]);

  // 中心經度 10°E（切口在白令海峽）；依陸地（已去掉南極）縮放，盡量填滿畫面
  const projection = useMemo(() => {
    const pr = geoNaturalEarth1().rotate([-10, 0]);
    return geo ? pr.fitExtent(worldBox(form, size.w, size.h), geo.land) : pr;
  }, [size, geo, form]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const P = (c: XY) => projection(c) as XY;

  const paths = useMemo(() => geo && {
    land: path(geo.land) ?? '',
    rivers: path(geo.rivers) ?? '',
    grat: path(geoGraticule10()) ?? '',
  }, [geo, path]);

  // 手機版地圖小：古文明只寫名稱。由近到遠找不和別的名稱、圓點重疊的位置，離得遠的再拉一條線
  const civSpots = useMemo(() => {
    type B = [number, number, number, number];
    type Spot = { x: number; y: number; far: boolean };
    if (!mobile) return new Map<string, Spot>();
    const fixed: B[] = world.regions.flatMap((r) => {
      const [x, y] = P(r.label), [ax, ay] = P(r.at), w = r.name.length * 7 + 9;
      return [[x - w, y - 13, x + w, y + 13], [ax - 6, ay - 6, ax + 6, ay + 6]] as B[];
    });
    for (const c of world.civilizations) { const [x, y] = P(c.at); fixed.push([x - 4, y - 4, x + 4, y + 4]); }
    const angles = { e: 0, s: 90, w: 180, n: 270 };
    const tries = [10, 20, 32, 46, 60].flatMap((gap) => [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180].map((turn) => ({ gap, turn })));
    const place = (list: typeof world.civilizations) => {
      const taken = [...fixed], out = new Map<string, Spot>();
      let total = 0;
      for (const c of list) {
        const [x, y] = P(c.at), w = c.name.length * 6.5 + 2, a0 = angles[c.side ?? 's'];
        // 近的、接近原本那一側的優先；往北會越過地區名牌、跑到不相干的地方，排最後
        const cost = ({ gap, turn }: (typeof tries)[number]) => gap + Math.abs(turn) * 0.12 + (Math.sin(((a0 + turn) * Math.PI) / 180) < -0.6 ? 60 : 0);
        let best = 200;
        for (const q of tries) {
          if (cost(q) >= best) continue;
          const a = ((a0 + q.turn) * Math.PI) / 180;
          const lx = x + Math.cos(a) * (q.gap + w), ly = y + Math.sin(a) * (q.gap + 8);
          const b: B = [lx - w, ly - 8, lx + w, ly + 8];
          if (b[0] < 2 || b[2] > size.w - 2 || taken.some((o) => b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3])) continue;
          best = cost(q); out.set(c.id, { x: lx, y: ly, far: q.gap > 10 });
        }
        const s = out.get(c.id);
        if (s) taken.push([s.x - w, s.y - 8, s.x + w, s.y + 8]);
        total += best * best;
      }
      return { out, total };
    };
    // 先放誰會影響後面的位置：輪流讓每個文明先放，取整體離得最近的一種
    const all = world.civilizations, west = [...all].sort((a, b) => a.at[0] - b.at[0]);
    const orders = [all, west, [...west].reverse()].flatMap((o) => o.map((c) => [c, ...o.filter((x) => x !== c)]));
    return orders.map(place).sort((a, b) => a.total - b.total)[0].out;
  }, [mobile, projection, world, size]);

  if (!paths) return <div className="loading">地圖準備中…</div>;

  return (
    <div className="world-page">
      <svg className="world-map" width={size.w} height={size.h}>
        <Defs stripes={[]} k={1} />
        <defs>
          <radialGradient id="civ-g">
            <stop offset="0" stopColor={M.seal} stopOpacity="0.55" />
            <stop offset="0.7" stopColor={M.seal} stopOpacity="0.22" />
            <stop offset="1" stopColor={M.seal} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={size.w} height={size.h} fill="url(#sea-g)" />
        <rect width={size.w} height={size.h} fill="url(#waves)" />
        <path d={paths.grat} fill="none" stroke={M.waveLine} strokeOpacity={0.12} strokeWidth={0.7} />
        <path d={paths.land} fill={M.coastGlow} stroke={M.coastGlow} strokeOpacity={0.5} strokeWidth={5} />
        <path d={paths.land} fill={M.land} stroke={M.coast} strokeWidth={1} filter="url(#wobble)" />
        <path d={paths.rivers} fill="none" stroke={M.river} strokeWidth={1.6} strokeLinecap="round" />

        {/* 古代文明 */}
        {world.civilizations.map((c) => {
          const [x, y] = P(c.at);
          const r = Math.max(14, Math.abs(P([c.at[0], c.at[1] + c.r])[1] - y));
          const spot = civSpots.get(c.id);
          if (mobile) return (
            <g key={c.id} className="civ">
              <circle cx={x} cy={y} r={9} fill="url(#civ-g)" stroke={M.seal} strokeOpacity={0.75} strokeDasharray="2.5 2.5" />
              {spot?.far && <line x1={x} y1={y} x2={spot.x} y2={spot.y} stroke={M.seal} strokeOpacity={0.7} strokeWidth={1} />}
              {spot && <text x={spot.x} y={spot.y + 4.5} textAnchor="middle" className="lbl-civ">{c.name}</text>}
            </g>
          );
          const off = r + 6;
          const [lx, ly, anchor] =
            c.side === 'n' ? [x, y - off - 18, 'middle'] :
            c.side === 'e' ? [x + off, y - 4, 'start'] :
            c.side === 'w' ? [x - off, y - 4, 'end'] : [x, y + off + 12, 'middle'];
          return (
            <g key={c.id} className="civ">
              <circle cx={x} cy={y} r={r} fill="url(#civ-g)" />
              <circle cx={x} cy={y} r={r} fill="none" stroke={M.seal} strokeOpacity={0.75} strokeWidth={1.3} strokeDasharray="3 3" />
              <text x={lx} y={ly} textAnchor={anchor} className="lbl-civ">{c.name}</text>
              <text x={lx} y={ly + 16} textAnchor={anchor} className="lbl-civ-sub">{c.where}・{yearText(c.since)}年起</text>
            </g>
          );
        })}

        {/* 入口牌的指示線 */}
        {world.regions.map((r) => {
          const [ax, ay] = P(r.at), [lx, ly] = P(r.label);
          return (
            <g key={r.id} className={r.ready ? 'lead ready' : 'lead'}>
              <line x1={lx} y1={ly} x2={ax} y2={ay} stroke={M.borderGold} strokeOpacity={r.ready ? 0.9 : 0.5} strokeWidth={1.5} strokeDasharray="5 4" />
              <circle cx={ax} cy={ay} r={5} fill={r.ready ? M.seal : '#6B5E48'} stroke={M.borderGold} strokeWidth={1.5} />
            </g>
          );
        })}
        <rect width={size.w} height={size.h} filter="url(#paper)" pointerEvents="none" />
        <rect width={size.w} height={size.h} fill="url(#vignette)" pointerEvents="none" />
      </svg>

      {mobile ? <>
        {world.regions.map((r) => {
          const [x, y] = P(r.label);
          return <span key={r.id} className={`region-tag${r.ready ? '' : ' soon'}`} style={{ left: x, top: y }} aria-hidden>{r.name}</span>;
        })}
        <nav className="region-list" aria-label="地區">
          {world.regions.map((r) => r.ready
            ? <a key={r.id} className="region-btn ready" href={href(r.id)}><b>{r.name}</b><span>看歷史 ▶</span></a>
            : <div key={r.id} className="region-btn soon"><b>{r.name}</b><span>製作中</span></div>)}
          {parallelRegions(world).length > 1 && <a className="pl-link" href={href(PARALLEL)}>世界一起看 ▶</a>}
        </nav>
      </> : <>
      {world.regions.map((r) => {
        const [x, y] = P(r.label);
        const style = { left: x, top: y };
        return r.ready
          ? <a key={r.id} className="region-btn ready" href={href(r.id)} style={style}><b>{r.name}</b><span>看歷史 ▶</span></a>
          : <div key={r.id} className="region-btn soon" style={style}><b>{r.name}</b><span>製作中</span></div>;
      })}
      </>}

      <header className="page-head">
        <h1>歷史地圖</h1>
        <p>點一個地方，開始看它的歷史</p>
      </header>

      {!mobile && parallelRegions(world).length > 1 && <a className="pl-link" href={href(PARALLEL)}>世界一起看 ▶</a>}

      <div className="world-key">
        <span className="key-civ" />古代文明出現的地方（大約時間）
      </div>
    </div>
  );
}
