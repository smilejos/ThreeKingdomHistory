import { useMemo, useState } from 'react';
import { ownershipAt, ownershipKey, identityAt, polityLabel, type Data } from '../lib/state';
import { isApprox } from '../lib/time';
import { EVIDENCE, type Evidence } from './evidence';
import { ICON_LEGEND, isCultureLens, type Lens } from '../lib/lens';

type CultureC = NonNullable<Data['cultures']>[number];
/** 同一族群（文化）分在幾處、各有一筆光暈時（例如遷徙前後的原鄉與新居），圖例只列一次，說明合在一起 */
function mergeByName(list: CultureC[]) {
  const m = new Map<string, CultureC>();
  for (const c of list) {
    const had = m.get(c.name);
    m.set(c.name, had ? { ...had, kid: [had.kid, c.kid].filter(Boolean).join('\n') } : c);
  }
  return [...m.values()];
}

export function Legend({ data, t, highlight, onHighlight, only, counts, onOnly, lens = 'power', mobile }: {
  data: Data; t: number; highlight?: string; onHighlight: (id?: string) => void; lens?: Lens;
  /** 只看這個勢力的事件；counts 是目前主題與事件多寡之下，各勢力有幾個事件 */
  only?: string; counts: Map<string, number>; onOnly: (id?: string) => void;
  /** 手機版：沒有滑鼠可以移上去，點一下展開介紹，再按鈕選「只看它的事件」 */
  mobile?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const [info, setInfo] = useState<string>();
  const tapInfo = (id: string) => setInfo((x) => (x === id ? undefined : id));
  const key = ownershipKey(data, t);
  const archaeology = data.meta.mode === 'archaeology';
  const tFrom = data.meta.territoryFrom;
  // 上古時代：版圖出現之前只列考古文化
  const showUnits = !archaeology || (tFrom !== undefined && t >= tFrom);
  const fuzzy = showUnits && isApprox(data.meta, t);
  const rows = useMemo(() => {
    const own = ownershipAt(data, t);
    const count = new Map<string, number>();
    for (const o of own.values()) {
      const list = o === null ? [] : Array.isArray(o) ? o : [o];
      for (const x of list) count.set(x, (count.get(x) ?? 0) + (Array.isArray(o) ? 0.5 : 1));
    }
    return data.polities
      .filter((p) => t >= p.t0 && t < p.t1 && (count.get(p.id) || !data.meta.landOnly && p.capitalsT.some((c) => t >= c.t0 && t < c.t1)))
      .map((p) => ({ p, n: count.get(p.id) ?? 0 }))
      .sort((a, b) => (a.p.kind === 'local' ? 1 : 0) - (b.p.kind === 'local' ? 1 : 0) || b.n - a.n);
  }, [key, data, Math.floor(t)]);
  const cultures = (data.cultures ?? []).filter((c) => t >= c.t0 && t < c.t1);
  // 考古文化與族群分布分開列（臺灣的原住民族群是 kind: people）
  const groups = ([['archaeology', '考古文化'], ['people', '族群']] as const)
    .map(([kind, label]) => ({ label, list: mergeByName(cultures.filter((c) => c.kind === kind)) })).filter((g) => g.list.length);
  const noun = data.meta.unitNoun ?? '郡';

  return (
    <div className={`legend ${open ? '' : 'closed'}`}>
      <button className="legend-head" onClick={() => setOpen(!open)}>{showUnits ? '勢力一覽' : groups[0]?.label ?? '考古文化'} {open ? '▴' : '▾'}</button>
      {open && (
        <ul>
          {isCultureLens(lens) && <>
            <li className="lg-sep">地圖上的圖示</li>
            {ICON_LEGEND[lens as 'thought-arts' | 'tech'].map((x) => (
              <li key={x.icon} className="lg-icon"><svg width={22} height={22} viewBox="-12 -12 24 24"><circle r={11} className="tm-disc" /><use href={`#${x.icon}`} x={-9} y={-9} width={18} height={18} /></svg><span className="lg-name">{x.label}</span></li>
            ))}
            <li className="lg-sep">勢力（淡色底圖）</li>
          </>}
          {fuzzy && <li className="lg-note">邊界是推估的，只表示大概範圍</li>}
          {showUnits && rows.map(({ p, n }) => {
            const identity = identityAt(p, t);
            const name = polityLabel(p, t);
            const events = counts.get(p.id) ?? 0;
            const picked = only === p.id;
            const can = events > 0 || picked;
            const toggle = () => { if (can) onOnly(picked ? undefined : p.id); };
            if (mobile) {
              const on = info === p.id;
              return (
                <li key={p.id} className={`m-row${picked ? ' picked' : ''}${on ? ' on' : ''}`}>
                  <button className="m-row-head" onClick={() => tapInfo(p.id)} aria-expanded={on}>
                    <span className={`lg-flag ${(identity.flag?.length ?? 0) > 1 ? 'two' : ''}`} style={{ background: p.color }}>{identity.flag ?? ''}</span>
                    <span className="lg-name">{name}</span>
                    {p.evidence?.map((ev) => <span key={ev} className={`ev-dot ev-${ev}`}>{EVIDENCE[ev].short}</span>)}
                    <span className="lg-n">{n ? `${Math.round(n)} ${noun}` : data.meta.unowned ? '不畫地盤' : '寄居'} {on ? '▴' : '▾'}</span>
                  </button>
                  {on && (
                    <div className="m-row-info">
                      {p.kid && <p>{p.kid}</p>}
                      {p.attested && <p>最早的證據：{p.attested}</p>}
                      {can ? <button onClick={toggle}>{picked ? '看回所有勢力的事件' : `只看它的 ${events} 個事件`}</button> : <small>這裡沒有它的事件</small>}
                    </div>
                  )}
                </li>
              );
            }
            const hint = picked ? '點一下，看回所有勢力的事件' : events ? `${events} 個事件，點一下只看它的事件` : '這裡沒有它的事件';
            return (
              <li key={p.id} className={`${highlight === p.id ? 'on' : ''}${picked ? ' picked' : ''}${can ? ' can' : ''}`}
                role="button" tabIndex={can ? 0 : -1} aria-pressed={picked} aria-disabled={!can}
                onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
                onMouseEnter={() => onHighlight(p.id)} onMouseLeave={() => onHighlight(undefined)}
                title={[name, p.kid, p.attested && `最早的證據：${p.attested}`, `（${hint}）`].filter(Boolean).join('\n')}>
                <span className={`lg-flag ${(identity.flag?.length ?? 0) > 1 ? 'two' : ''}`} style={{ background: p.color }}>{identity.flag ?? ''}</span>
                <span className="lg-name">{name}</span>
                {p.evidence?.map((ev) => <span key={ev} className={`ev-dot ev-${ev}`} title={EVIDENCE[ev].label}>{EVIDENCE[ev].short}</span>)}
                <span className="lg-n">{n ? `${Math.round(n)} ${noun}` : data.meta.unowned ? '不畫地盤' : '寄居'}</span>
              </li>
            );
          })}
          {showUnits && <li className="lg-none"><span className={data.meta.unowned ? 'lg-flag plain' : 'lg-flag hatch'} /><span className="lg-name">{archaeology || (fuzzy && !data.meta.unowned) ? '不清楚' : data.meta.unowned ?? '沒有人管理'}</span></li>}
          {groups.map((g, i) => [
            (showUnits || i > 0) && <li key={`sep-${g.label}`} className="lg-sep">{g.label}</li>,
            ...g.list.map((c) => (
              <li key={c.id} title={c.kid} className={mobile && c.kid ? 'm-tap' : undefined} onClick={mobile && c.kid ? () => tapInfo(c.id) : undefined}>
                <span className="lg-flag lg-glow" style={{ background: c.color }} />
                <span className="lg-name">{c.name}{c.kind !== 'people' && c.link && <small>{c.link}</small>}{mobile && info === c.id && <small className="m-kid">{c.kid}</small>}</span>
              </li>
            )),
          ])}
          {archaeology && !showUnits && !cultures.length && <li className="lg-none"><span className="lg-name">這段時間還沒有找到大型遺址</span></li>}
          {archaeology && <li className="lg-sep">我們怎麼知道？</li>}
          {archaeology && (Object.keys(EVIDENCE) as Evidence[]).map((ev) => (
            <li key={ev} title={EVIDENCE[ev].hint}><span className={`ev ev-${ev}`}>{EVIDENCE[ev].label}</span>{mobile && <small className="m-kid">{EVIDENCE[ev].hint}</small>}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
