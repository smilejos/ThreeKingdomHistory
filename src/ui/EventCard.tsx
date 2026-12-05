import { useEffect, useRef, useState } from 'react';
import { identityAt, type Data, type EventC } from '../lib/state';
import { eraLabel, isApprox, monthLabel, westernLabel } from '../lib/time';
import { EVIDENCE } from './evidence';

const TYPE_LABEL: Record<string, string> = {
  battle: '戰役', siege: '攻城戰', politics: '大事件', alliance: '結盟', death: '人物逝世', succession: '接班',
  migration: '遷移', founding: '建國', surrender: '投降', story: '小故事',
  work: '作品', belief: '思想與宗教', invention: '發明與技術', building: '工程與建築', science: '天文、曆法、醫學', journey: '交流與旅行',
};

export function EventCard({ data, event, onClose, sheet, onExpand }: {
  data: Data; event: EventC; onClose: () => void;
  /** 手機直放：卡片先露出標題和兩行說明，點一下或往上滑才看全文 */
  sheet?: boolean; onExpand?: () => void;
}) {
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const touchY = useRef<number>();
  const swiped = useRef(false);
  useEffect(() => { setOpen(false); cardRef.current?.scrollTo(0, 0); }, [event.id]);
  const expand = () => { setOpen(true); onExpand?.(); };
  const fold = () => { setOpen(false); cardRef.current?.scrollTo(0, 0); };
  const sheetProps = sheet ? {
    onTouchStart: (e: React.TouchEvent) => { touchY.current = e.touches[0].clientY; swiped.current = false; },
    onTouchEnd: (e: React.TouchEvent) => {
      if (touchY.current === undefined) return;
      const dy = e.changedTouches[0].clientY - touchY.current;
      touchY.current = undefined;
      if (Math.abs(dy) < 36) return;
      swiped.current = true;
      // 往上滑展開；往下滑先收合，已經收合就關掉（正在捲動內文時不算）
      if (dy < 0) { if (!open) expand(); } else if (!open) onClose(); else if ((cardRef.current?.scrollTop ?? 0) <= 0) fold();
    },
    onClick: () => { if (!open && !swiped.current) expand(); swiped.current = false; },
  } : {};
  const polity = new Map(data.polities.map((p) => [p.id, p]));
  const globalEra = eraLabel(data.eras, event.t0);
  const participants = [...new Set(event.sides.flatMap((side) => side.polity ?? []))];
  const eras = participants.flatMap((id) => {
    const p = polity.get(id);
    const era = eraLabel(data.eras, event.t0, id);
    return p && era ? [`${identityAt(p, event.t0).flag ?? p.name}・${era.era}${era.year}`] : [];
  });
  const month = monthLabel(event.t0, event.start);
  const approx = isApprox(data.meta, event.t0);
  const date = approx || event.yearOnly
    ? westernLabel(event.t0, data.eras)
    : globalEra
      ? `${globalEra.era}${globalEra.year}${month}・${westernLabel(event.t0, data.eras)}`
      : `${westernLabel(event.t0, data.eras)}${month}${eras.length ? `（${eras.join('、')}）` : ''}`;
  const winSide = event.sides.find((s) => event.winner !== undefined && (s.polity ?? s.name) === event.winner);
  // 不是勢力的一方（族群、部落、民眾）：顏色用地圖上同名族群的光暈色，沒有就用中性色
  const folkColor = (name?: string) => data.cultures?.find((c) => c.name === name)?.color ?? '#7A6A52';
  const isFight = event.type === 'battle' || event.type === 'siege';

  return (
    <div className={`event-card imp-${event.importance}${sheet ? (open ? ' open' : ' peek') : ''}`} key={event.id} ref={cardRef} {...sheetProps}>
      {sheet && <button className="card-grip" onClick={(e) => { e.stopPropagation(); if (open) fold(); else expand(); }} aria-expanded={open}>{open ? '收起 ▾' : '看全文 ▴'}</button>}
      <button className="card-close" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="關閉">×</button>
      <div className="card-type">{TYPE_LABEL[event.type]}</div>
      <h2>{event.title}</h2>
      <div className="card-date">{approx || (event.yearOnly ? event.yearOnly === 'about' : event.start.startsWith('~')) ? '約 ' : ''}{date}</div>
      {event.evidence && event.evidence.length > 0 && (
        <div className="card-evidence">
          {event.evidence.map((ev) => <span key={ev} className={`ev ev-${ev}`} title={EVIDENCE[ev].hint}>{EVIDENCE[ev].label}</span>)}
        </div>
      )}

      {event.sides.length > 0 && (
        <div className={`card-sides ${isFight && event.sides.length >= 2 ? 'versus' : ''}`}>
          {event.sides.map((s, i) => {
            const p = s.polity ? polity.get(s.polity) : undefined;
            const identity = p && identityAt(p, event.t0);
            return (
              <div key={i} className="side">
                {isFight && i > 0 && (s.team ?? `#${i}`) !== (event.sides[i - 1].team ?? `#${i - 1}`) && <div className="vs">VS</div>}
                {isFight && i > 0 && s.team !== undefined && s.team === event.sides[i - 1].team && <div className="vs ally">＋</div>}
                <div className={`side-flag ${(identity?.flag?.length ?? 0) > 1 ? 'two' : ''}`} style={{ background: p?.color ?? folkColor(s.name) }}>{identity?.flag ?? s.name?.[0] ?? '　'}</div>
                <div className="side-text">
                  <b>{s.name ?? (s.leaders.join('、') || identity?.name)}</b>
                  {s.name && s.leaders.length > 0 && <small>{s.leaders.join('、')}</small>}
                  {s.troops && <small>{s.troops}</small>}
                </div>
                {winSide && (winSide === s || (s.team !== undefined && s.team === winSide.team)) && <div className="win">勝</div>}
              </div>
            );
          })}
        </div>
      )}

      {event.people && event.people.length > 0 && <div className="card-people"><span>人物</span>{event.people.join('、')}</div>}

      <p className="card-kid">{event.kid}</p>

      {(event.detail || event.sources.length > 0) && (
        <div className="card-more">
          <button onClick={() => setMore(!more)}>{more ? '收起' : '給大人看的補充 ▾'}</button>
          {more && (
            <div className="card-detail">
              {event.detail && <p>{event.detail}</p>}
              {event.sources.length > 0 && <p className="src">出處：{event.sources.join('；')}</p>}
              {event.status === 'draft' && <p className="draft">⚠ 此筆資料為初稿，尚待覆核</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
