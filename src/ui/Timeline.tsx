import { useRef } from 'react';
import type { Data, EventC } from '../lib/state';
import { eraLabel, monthLabel, westernLabel, yearOf } from '../lib/time';

type Props = {
  data: Data;
  t: number;
  playing: boolean;
  speed: number;
  follow: boolean;
  onSeek: (t: number) => void;
  onToggle: () => void;
  onSpeed: (s: number) => void;
  onStep: (dir: 1 | -1) => void;
  onFollow: (v: boolean) => void;
  onSelectEvent: (e: EventC) => void;
};

export function Timeline({ data, t, playing, speed, follow, onSeek, onToggle, onSpeed, onStep, onFollow, onSelectEvent }: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const { start, end } = data.meta;
  const pct = (x: number) => ((x - start) / (end - start)) * 100;
  const label = eraLabel(data.eras, t);
  const polityColor = new Map(data.polities.map((p) => [p.id, p.color]));

  const seekFromEvent = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect();
    onSeek(start + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (end - start));
  };

  const years: number[] = [];
  const endYear = yearOf(end);
  const span = endYear - yearOf(start);
  const tickStep = span <= 25 ? 2 : span <= 60 ? 5 : 10;
  for (let y = Math.ceil((yearOf(start) + 1) / tickStep) * tickStep; y < endYear; y += tickStep) {
    if (endYear - y >= tickStep / 2) years.push(y);
  }
  years.push(endYear);

  return (
    <div className="timeline">
      <div className="tl-controls">
        <div className="tl-date">
          <div className="tl-era">{label ? <>{label.era}<b>{label.year}</b></> : westernLabel(t)}</div>
          <div className="tl-month">{monthLabel(t)}{label && <span>　{westernLabel(t)}</span>}</div>
        </div>
        <div className="tl-buttons">
          <button className="btn-step" onClick={() => onStep(-1)} title="上一個事件">⏮</button>
          <button className="btn-play" onClick={onToggle} title={playing ? '暫停' : '播放'}>{playing ? '❚❚' : '▶'}</button>
          <button className="btn-step" onClick={() => onStep(1)} title="下一個事件">⏭</button>
        </div>
        <div className="tl-options">
          <div className="seg">
            {[[0.5, '慢'], [1, '中'], [2, '快']].map(([s, l]) => (
              <button key={s} className={speed === s ? 'on' : ''} onClick={() => onSpeed(s as number)}>{l}</button>
            ))}
          </div>
          <label className="follow"><input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} /> 鏡頭跟著事件走</label>
        </div>
      </div>

      <div className="tl-track-wrap">
        <div className="tl-bar" ref={barRef}
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); seekFromEvent(e.clientX); }}
          onPointerMove={(e) => { if (e.buttons) seekFromEvent(e.clientX); }}>
          <div className="tl-fill" style={{ width: `${pct(t)}%` }} />
          {years.map((y) => (
            <div key={y} className="tl-tick" style={{ left: `${pct(y * 12)}%` }}>
              <span>{y}</span>
            </div>
          ))}
          {data.events.map((e) => (
            <button key={e.id} className={`tl-dot imp-${e.importance} ${t >= e.t0 ? 'past' : ''}`}
              style={{ left: `${pct(e.t0 + 0.5)}%`, background: polityColor.get(e.sides[0]?.polity ?? '') ?? '#999' }}
              title={e.title}
              onPointerDown={(ev) => ev.stopPropagation()}
              onClick={(ev) => { ev.stopPropagation(); onSelectEvent(e); }} />
          ))}
          <div className="tl-knob" style={{ left: `${pct(t)}%` }} />
        </div>
      </div>
    </div>
  );
}
