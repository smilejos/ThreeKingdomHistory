import { useMemo, useState } from 'react';
import { ownershipAt, ownershipKey, identityAt, leaderAt, type Data } from '../lib/state';
import { EVIDENCE, type Evidence } from './evidence';

export function Legend({ data, t, highlight, onHighlight }: {
  data: Data; t: number; highlight?: string; onHighlight: (id?: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const key = ownershipKey(data, t);
  const rows = useMemo(() => {
    const own = ownershipAt(data, t);
    const count = new Map<string, number>();
    for (const o of own.values()) {
      const list = o === null ? [] : Array.isArray(o) ? o : [o];
      for (const x of list) count.set(x, (count.get(x) ?? 0) + (Array.isArray(o) ? 0.5 : 1));
    }
    return data.polities
      .filter((p) => t >= p.t0 && t < p.t1 && (count.get(p.id) || p.capitalsT.some((c) => t >= c.t0 && t < c.t1)))
      .map((p) => ({ p, n: count.get(p.id) ?? 0 }))
      .sort((a, b) => (a.p.kind === 'local' ? 1 : 0) - (b.p.kind === 'local' ? 1 : 0) || b.n - a.n);
  }, [key, data, Math.floor(t)]);

  if (data.meta.mode === 'archaeology') {
    const cultures = (data.cultures ?? []).filter((c) => t >= c.t0 && t < c.t1);
    return (
      <div className={`legend ${open ? '' : 'closed'}`}>
        <button className="legend-head" onClick={() => setOpen(!open)}>考古文化 {open ? '▴' : '▾'}</button>
        {open && (
          <ul>
            {cultures.map((c) => (
              <li key={c.id} title={c.kid}>
                <span className="lg-flag lg-glow" style={{ background: c.color }} />
                <span className="lg-name">{c.name}{c.link && <small>{c.link}</small>}</span>
              </li>
            ))}
            {!cultures.length && <li className="lg-none"><span className="lg-name">這段時間還沒有找到大型遺址</span></li>}
            <li className="lg-sep">我們怎麼知道？</li>
            {(Object.keys(EVIDENCE) as Evidence[]).map((ev) => (
              <li key={ev} title={EVIDENCE[ev].hint}><span className={`ev ev-${ev}`}>{EVIDENCE[ev].label}</span></li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className={`legend ${open ? '' : 'closed'}`}>
      <button className="legend-head" onClick={() => setOpen(!open)}>勢力一覽 {open ? '▴' : '▾'}</button>
      {open && (
        <ul>
          {rows.map(({ p, n }) => {
            const identity = identityAt(p, t);
            const name = p.kind === 'local' || p.kind === 'court' || p.kind === 'people' || identity !== p ? identity.name : leaderAt(p, t)?.name ?? p.name;
            return (
              <li key={p.id} className={highlight === p.id ? 'on' : ''}
                onMouseEnter={() => onHighlight(p.id)} onMouseLeave={() => onHighlight(undefined)} title={p.kid}>
                <span className="lg-flag" style={{ background: p.color }}>{identity.flag ?? ''}</span>
                <span className="lg-name">{name}</span>
                <span className="lg-n">{n ? `${Math.round(n)} 郡` : '寄居'}</span>
              </li>
            );
          })}
          <li className="lg-none"><span className="lg-flag hatch" /><span className="lg-name">沒有人管理</span></li>
        </ul>
      )}
    </div>
  );
}
