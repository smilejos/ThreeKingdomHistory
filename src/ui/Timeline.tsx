import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TOPIC_COLOR } from '../lib/lens';
import { eventTopics } from '../data/schema';
import type { Data, EventC } from '../lib/state';
import { eraLabel, isApprox, monthLabel, westernLabel, yearText } from '../lib/time';
import { makeScale, makeTicks } from './timeScale';

/** 兩側壓縮區事件點的最小間距（px）：重大事件點縮小後約 9px 寬 */
const CTX_GAP = 10;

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
  /** 手機版：速度與鏡頭收進選單；點橫軸時自動選最近的事件點 */
  mobile?: boolean;
};

/** 手機版：手指點下去離事件點多近（px）就算點到它 */
const TAP_REACH = 22;
/** 手機版：手指移動超過這個距離（px）才算拖曳 */
const DRAG_FROM = 6;

export function Timeline({ data, t, playing, speed, follow, onSeek, onToggle, onSpeed, onStep, onFollow, onSelectEvent, mobile }: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; moved: boolean }>();
  const { start, end } = data.meta;
  const approx = isApprox(data.meta, t);
  const label = approx ? undefined : eraLabel(data.eras, t);
  // toT 把閏月放在同名月份的後半段，事件日期保留閏月標記。
  const leapMonths = useMemo(() => {
    const dates = new Map<number, string>();
    for (const e of data.events) {
      if (e.start.includes('-閏')) dates.set(Math.floor(e.t0), e.start);
      if (e.end?.includes('-閏')) dates.set(Math.floor(e.t1), e.end);
    }
    return dates;
  }, [data.events]);
  const month = Math.floor(t);
  const leapDate = t >= month + 0.5 ? leapMonths.get(month) : undefined;
  // 這個月的事件都只知道年份：月份只是落點，不顯示（和事件卡一致）
  const yearOnlyMonths = useMemo(() => {
    const s = new Set<number>();
    for (const e of data.events) if (e.yearOnly) s.add(Math.floor(e.t0));
    for (const e of data.events) if (!e.yearOnly) s.delete(Math.floor(e.t0));
    return s;
  }, [data.events]);
  const polityColor = new Map(data.polities.map((p) => [p.id, p.color]));

  // 橫軸寬度（算刻度文字會不會太擠）
  const [width, setWidth] = useState(1000);
  useLayoutEffect(() => {
    const el = barRef.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 比例尺的中心：
  // - 拖曳時凍結（否則游標下的年份會跟著跑）
  // - 跳到別的時間（點事件、上一個／下一個、放開拖曳）時，中心在 0.4 秒內平滑移過去；
  //   每一幀都重算整條比例尺，所以任何瞬間主要區塊的每一年都等寬、標籤也不會重疊
  const [dragT, setDragT] = useState<number>();
  const [animC, setAnimC] = useState<number>();
  const shownC = useRef(t);
  useEffect(() => {
    if (dragT !== undefined) return;
    const from = shownC.current;
    if (Math.abs(t - from) <= 2) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 400);
      const e = 1 - (1 - k) ** 3;
      setAnimC(k < 1 ? from + (t - from) * e : undefined);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [t, dragT]);
  const center = dragT ?? animC ?? t;
  shownC.current = center;
  const scale = makeScale(start, end, center, data.meta.mode === 'archaeology');
  const pct = (m: number) => scale.x(m) * 100;

  const seekFromEvent = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect();
    onSeek(scale.inv((clientX - r.left) / r.width));
  };

  const ticks = makeTicks(scale, start, end, width);
  const split = scale.segs.length > 1;

  // 兩側壓縮區的事件點會疊在一起，點下去常常選到旁邊的事件：
  // 依重要度（同級取較早）保留，與已保留的點太近的就不畫，讓每個看得到的點都點得到自己
  const isCtx = (e: EventC) => split && (e.t0 < scale.f0 || e.t0 > scale.f1);
  const ctxShown = new Set<string>();
  if (split) {
    const xs: number[] = [];
    const cands = data.events.filter((e) => isCtx(e) && e.importance <= 2)
      .sort((a, b) => a.importance - b.importance || a.t0 - b.t0);
    for (const e of cands) {
      const x = scale.x(e.t0 + 0.5) * width;
      if (xs.some((q) => Math.abs(q - x) < CTX_GAP)) continue;
      xs.push(x);
      ctxShown.add(e.id);
    }
  }

  // 手機版：事件點太小，手指點不準。點一下＝選最近的事件點，附近沒有才跳到那一年；移動手指＝拖曳
  const tapAt = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect(), px = clientX - r.left;
    let best: EventC | undefined, score = Infinity;
    for (const e of data.events) {
      if (isCtx(e) && !ctxShown.has(e.id)) continue;
      const d = Math.abs(scale.x(e.t0 + 0.5) * r.width - px);
      // 一樣近的時候，重要的事件優先
      if (d <= TAP_REACH && d + e.importance * 3 < score) { best = e; score = d + e.importance * 3; }
    }
    if (best) onSelectEvent(best); else seekFromEvent(clientX);
  };
  const barHandlers = mobile ? {
    onPointerDown: (e: React.PointerEvent) => { barRef.current!.setPointerCapture(e.pointerId); press.current = { x: e.clientX, moved: false }; },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!p.moved && Math.abs(e.clientX - p.x) < DRAG_FROM) return;
      if (!p.moved) { p.moved = true; setDragT(t); }
      seekFromEvent(e.clientX);
    },
    onPointerUp: (e: React.PointerEvent) => { const p = press.current; press.current = undefined; if (p && !p.moved) tapAt(e.clientX); setDragT(undefined); },
    onPointerCancel: () => { press.current = undefined; setDragT(undefined); },
  } : {
    onPointerDown: (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDragT(t); seekFromEvent(e.clientX); },
    onPointerMove: (e: React.PointerEvent) => { if (e.buttons) seekFromEvent(e.clientX); },
    onPointerUp: () => setDragT(undefined),
    onPointerCancel: () => setDragT(undefined),
  };

  return (
    <div className="timeline">
      <div className="tl-controls">
        <div className="tl-date">
          <div className="tl-era">{label ? <>{label.era}<b>{label.year}</b></> : `${approx ? '約 ' : ''}${westernLabel(t, data.eras)}`}</div>
          <div className="tl-month">{approx ? '年代是推估的' : yearOnlyMonths.has(month) ? '\u00a0' : <>{monthLabel(t, leapDate)}{label && <span>　{westernLabel(t, data.eras)}</span>}</>}</div>
        </div>
        <div className="tl-buttons">
          <button className="btn-step" onClick={() => onStep(-1)} title="上一個事件">⏮</button>
          <button className="btn-play" onClick={onToggle} title={playing ? '暫停' : '播放'}>{playing ? '❚❚' : '▶'}</button>
          <button className="btn-step" onClick={() => onStep(1)} title="下一個事件">⏭</button>
        </div>
        {!mobile && <PlayOptions speed={speed} follow={follow} onSpeed={onSpeed} onFollow={onFollow} />}
      </div>

      <div className="tl-track-wrap">
        <div className="tl-bar" ref={barRef} {...barHandlers}>
          {split && <>
            <div className="tl-zone l" style={{ left: 0, width: `${pct(scale.f0)}%` }} />
            <div className="tl-zone r" style={{ left: `${pct(scale.f1)}%`, right: 0 }} />
          </>}
          <div className="tl-fill" style={{ width: `${pct(t)}%` }} />
          {ticks.map(({ y, ctx, label: showLabel }) => (
            <div key={y} className={`tl-tick${ctx ? ' ctx' : ''}`} style={{ left: `${pct(y * 12)}%` }}>
              {showLabel && <span>{yearText({ y, approx: false })}</span>}
            </div>
          ))}
          {data.events.map((e) => {
            const ctx = isCtx(e);
            if (ctx && !ctxShown.has(e.id)) return null;
            return (
              <button key={e.id} className={`tl-dot imp-${e.importance} ${t >= e.t0 ? 'past' : ''}${ctx ? ' ctx' : ''}`}
                style={{ left: `${pct(e.t0 + 0.5)}%`, background: polityColor.get(e.sides[0]?.polity ?? '') ?? TOPIC_COLOR[eventTopics(e)[0] ?? 'power'] }}
                title={e.title}
                onPointerDown={(ev) => ev.stopPropagation()}
                onClick={(ev) => { ev.stopPropagation(); onSelectEvent(e); }} />
            );
          })}
          <div className="tl-knob" style={{ left: `${pct(t)}%` }} />
        </div>
      </div>
    </div>
  );
}

/** 播放速度與鏡頭跟隨：電腦版在時間軸左下，手機版在 ☰ 選單 */
export function PlayOptions({ speed, follow, onSpeed, onFollow }: Pick<Props, 'speed' | 'follow' | 'onSpeed' | 'onFollow'>) {
  return (
    <div className="tl-options">
      <div className="seg">
        {[[0.5, '慢'], [1, '中'], [2, '快']].map(([s, l]) => (
          <button key={s} className={speed === s ? 'on' : ''} onClick={() => onSpeed(s as number)}>{l}</button>
        ))}
      </div>
      <label className="follow"><input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} /> 鏡頭跟著事件走</label>
    </div>
  );
}
