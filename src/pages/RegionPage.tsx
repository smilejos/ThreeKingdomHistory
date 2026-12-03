import type { WorldData } from '../data/schema';
import { href, useDocTitle } from '../lib/route';
import { PARALLEL } from '../lib/parallel';
import { yearText } from '../lib/time';
import { LENSES, lensAvailable, rememberLens, type Lens } from '../lib/lens';

type Region = WorldData['regions'][number];
type Period = WorldData['timelines'][string][number];

/** 地區年代線：朝代由上（古）而下（今），左右交錯排在一條縱軸兩側，每格大小相近。上方先選主題。 */
export function RegionPage({ region, periods, others, lens }: { region: Region; periods: Period[]; others: Region[]; lens: Lens }) {
  useDocTitle(`${region.name}歷史地圖`);
  const pick = (l: Lens) => { rememberLens(l); window.location.hash = href(region.id, ...(l === 'power' ? [] : [l])); };
  return (
    <div className="region-page">
      <a className="back" href={href()}>◀ 世界地圖</a>
      <header className="page-head">
        <h1>{region.name}</h1>
        <p>想看哪一種歷史？選好以後，點一個{region.id === 'cn' ? '朝代' : '時期'}</p>
        <LensTabs lens={lens} onPick={pick} />
        {others.length > 0 && <a className="pl-link" href={href(PARALLEL)}>和{others.map((o) => o.name).join('、')}排在一起看 ▶</a>}
      </header>
      <ol className="periods">
        {periods.map((p, i) => {
          const ready = !!p.era && lensAvailable(lens, p.topics);
          const years = `${yearText(p.start)} – ${p.end ? yearText(p.end) : '至今'}`;
          const body = (
            <>
              <b className="pd-name">{p.name}</b>
              <span className="pd-info">
                <span className="pd-years">{years}</span>
                {p.note && <span className="pd-note" title={p.note}>{p.note}</span>}
              </span>
              {ready ? <span className="pd-go">進入 ▶</span> : <span className="pd-soon">製作中</span>}
            </>
          );
          return (
            <li key={p.id} className={i % 2 ? 'right' : 'left'}>
              {ready
                ? <a className="period ready" href={href(region.id, p.id, ...(lens === 'power' ? [] : [lens]))}>{body}</a>
                : <div className="period soon" aria-disabled="true">{body}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** 主題切換按鈕列；available 未給時全部可按 */
export function LensTabs({ lens, onPick, available }: { lens: Lens; onPick: (l: Lens) => void; available?: (l: Lens) => boolean }) {
  return (
    <nav className="lens-tabs" aria-label="主題">
      {LENSES.map((l) => {
        const ok = available ? available(l.id) : true;
        return (
          <button key={l.id} className={`lens-tab lens-${l.id}${lens === l.id ? ' on' : ''}`} disabled={!ok}
            title={ok ? undefined : '這個朝代的這個主題還在製作中'} onClick={() => onPick(l.id)}>
            {l.name}
          </button>
        );
      })}
    </nav>
  );
}
