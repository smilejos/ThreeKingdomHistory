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

type XY = [number, number];
const MARGIN = { top: 96, right: 20, bottom: 20, left: 20 };

/** 世界地圖：地區入口（中國、台灣、歐洲、北美洲）＋古代文明分布 */
export function WorldPage({ world }: { world: WorldData }) {
  useDocTitle('歷史地圖');
  const together = parallelRegions(world);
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
    return geo ? pr.fitExtent([[MARGIN.left, MARGIN.top], [size.w - MARGIN.right, size.h - MARGIN.bottom]], geo.land) : pr;
  }, [size, geo]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const P = (c: XY) => projection(c) as XY;

  const paths = useMemo(() => geo && {
    land: path(geo.land) ?? '',
    rivers: path(geo.rivers) ?? '',
    grat: path(geoGraticule10()) ?? '',
  }, [geo, path]);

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

      {world.regions.map((r) => {
        const [x, y] = P(r.label);
        const style = { left: x, top: y };
        return r.ready
          ? <a key={r.id} className="region-btn ready" href={href(r.id)} style={style}><b>{r.name}</b><span>看歷史 ▶</span></a>
          : <div key={r.id} className="region-btn soon" style={style}><b>{r.name}</b><span>製作中</span></div>;
      })}

      <header className="page-head">
        <h1>歷史地圖</h1>
        <p>點一個地方，開始看它的歷史</p>
      </header>

      {together.length > 1 && <a className="pl-link" href={href(PARALLEL)}>{together.map((r) => r.name).join('、')}排在一起看 ▶</a>}

      <div className="world-key">
        <span className="key-civ" />古代文明出現的地方（大約時間）
      </div>
    </div>
  );
}
