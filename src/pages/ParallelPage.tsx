import { useEffect, useMemo, useRef, useState } from 'react';
import type { WorldData } from '../data/schema';
import { layoutParallel, parallelRegions, parallelTicks } from '../lib/parallel';
import { href, useDocTitle } from '../lib/route';
import { yearText } from '../lib/time';

/** 並排年代線：各地區用同一條年份刻度，移動滑鼠（或捲動）就看到同一年各地是什麼時期 */
export function ParallelPage({ world }: { world: WorldData }) {
  useDocTitle('世界一起看');
  const regions = useMemo(() => parallelRegions(world), [world]);
  const layout = useMemo(() => layoutParallel(regions.map((r) => world.timelines[r.id])), [regions, world]);
  const ticks = useMemo(() => parallelTicks(layout), [layout]);
  const board = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);
  // 指標在畫面上的高度；沒有指標（觸控、剛進來）時用畫面中央
  const pointer = useRef<number>();
  const [px, setPx] = useState(0);

  const update = () => {
    const b = board.current?.getBoundingClientRect(), v = page.current?.getBoundingClientRect();
    if (!b || !v) return;
    const y = pointer.current ?? v.top + v.height / 2;
    setPx(Math.max(0, Math.min(layout.height - 1, y - b.top)));
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [layout]);

  const year = layout.year(px);
  const active = layout.columns.map((cs) => cs.filter((c) => px >= c.top && px < c.bottom));

  return (
    <div className="region-page parallel-page" ref={page} onScroll={update}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') { pointer.current = e.clientY; update(); } }}
      onPointerLeave={() => { pointer.current = undefined; update(); }}>
      <a className="back" href={href()}>◀<span className="back-text"> 世界地圖</span></a>
      <header className="page-head">
        <h1>世界一起看</h1>
        <div className="pl-now" aria-live="polite">
          <b className="pl-year">{year > 0 ? `${year} 年` : `前 ${1 - year} 年`}</b>
          {regions.map((r, i) => {
            const now = active[i], c = now[0];
            const over = c?.p.until !== undefined && year > c.p.until;
            return <span key={r.id}><i>{r.name}</i>{over ? <em>地圖只到 {c.p.until} 年</em> : <b className={now.length > 1 ? 'two' : undefined}>{now.map((x) => x.p.name).join('、')}</b>}</span>;
          })}
        </div>
      </header>
      <div className="pl-wrap">
        <div className="pl-board" ref={board} style={{ height: layout.height }}>
          <div className="pl-axis">
            {ticks.map((t) => <span key={t.y} className={t.major ? 'major' : ''} style={{ top: t.px }}>{yearText({ y: t.y, approx: false })}</span>)}
          </div>
          {layout.columns.map((cards, i) => (
            <div key={regions[i].id} className="pl-col">
              {cards.map((c) => {
                const years = `${yearText(c.p.start)} – ${c.p.end ? yearText(c.p.end) : '至今'}`;
                const body = <span className="pl-text"><b>{c.p.name}</b><small>{years}{c.p.note && `・${c.p.note}`}</small></span>;
                // 「至今」的格子裡，地圖還沒做到的年份畫淡
                const rest = c.p.until !== undefined && c.p.until + 1 < c.y1 && <i className="pl-rest" style={{ top: layout.pos(c.p.until + 1) - c.top }} />;
                const cls = `pl-card${c.deep ? ' deep' : ''}${active[i].includes(c) ? ' on' : ''}${c.lane === undefined ? '' : c.lane ? ' half right' : ' half'}`;
                const style = { top: c.top, height: c.bottom - c.top - 3 };
                return c.p.era
                  ? <a key={c.p.id} className={cls} style={style} href={href(regions[i].id, c.p.id)} title={`${c.p.name}　${years}`}>{body}{rest}</a>
                  : <div key={c.p.id} className={`${cls} soon`} style={style}>{body}{rest}</div>;
              })}
            </div>
          ))}
          <div className="pl-line" style={{ top: px }} />
        </div>
      </div>
    </div>
  );
}
