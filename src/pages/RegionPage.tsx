import type { WorldData } from '../data/schema';
import { href, useDocTitle } from '../lib/route';
import { yearText } from '../lib/time';

type Region = WorldData['regions'][number];
type Period = WorldData['timelines'][string][number];

/** 地區年代線：朝代由上（古）而下（今），左右交錯排在一條縱軸兩側，每格大小相近。 */
export function RegionPage({ region, periods }: { region: Region; periods: Period[] }) {
  useDocTitle(`${region.name}歷史地圖`);
  return (
    <div className="region-page">
      <a className="back" href={href()}>◀ 世界地圖</a>
      <header className="page-head">
        <h1>{region.name}</h1>
        <p>點一個朝代，看看那時候發生了什麼</p>
      </header>
      <ol className="periods">
        {periods.map((p, i) => {
          const years = `${yearText(p.start)} – ${p.end ? yearText(p.end) : ''}`;
          const body = (
            <>
              <b className="pd-name">{p.name}</b>
              <span className="pd-info">
                <span className="pd-years">{years}</span>
                {p.note && <span className="pd-note">{p.note}</span>}
              </span>
              {p.era ? <span className="pd-go">進入 ▶</span> : <span className="pd-soon">製作中</span>}
            </>
          );
          return (
            <li key={p.id} className={i % 2 ? 'right' : 'left'}>
              {p.era
                ? <a className="period ready" href={href(region.id, p.id)}>{body}</a>
                : <div className="period soon" aria-disabled="true">{body}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
