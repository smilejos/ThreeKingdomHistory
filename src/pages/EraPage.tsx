import { useEffect, useMemo, useRef, useState } from 'react';
import { MapView, type Geo } from '../map/MapView';
import { Timeline } from '../ui/Timeline';
import { EventCard } from '../ui/EventCard';
import { Legend } from '../ui/Legend';
import { cardExpired, changesOf, focusEvent, pace, polityLabel, type Data, type EventC } from '../lib/state';
import { href, useDocTitle } from '../lib/route';
import { themeColor } from '../theme';
import type { WorldData } from '../data/schema';
import { LensTabs } from './RegionPage';
import { DETAILS, eventsForLens, initialDetail, isCultureLens, lensAvailable, rememberDetail, rememberLens, type Detail, type Lens } from '../lib/lens';

/** 速度 1 時，每秒前進的月數 */
const BASE_RATE = 1.0;

type Region = WorldData['regions'][number];
type Period = WorldData['timelines'][string][number];

export function EraPage({ region, period, siblings, lens: wanted }: { region: Region; period: Period; siblings: Period[]; lens: Lens }) {
  const [data, setData] = useState<Data>();
  const [geo, setGeo] = useState<Geo>();
  const [err, setErr] = useState<string>();
  useDocTitle(`${period.name} · ${region.name}歷史地圖`);

  useEffect(() => {
    const get = (p: string) => fetch(`./data/${p}`).then((r) => { if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); });
    // 先讀時代資料，才知道要用哪一套單元集（郡界、底圖、地形圖）
    get(`${period.era}.json`)
      .then((d: Data) => {
        const set = d.meta.unitSet;
        return Promise.all([get(`geo/${set}.json`), get(`geo/${set}-base.json`), get(`geo/${set}-relief.json`)])
          .then(([units, base, relief]: [Geo['units'], Geo['base'], Geo['relief']]) => {
            setData({ ...d, polities: d.polities.map((p) => ({ ...p, color: themeColor(p.color) })) });
            setGeo({ set, units, base, relief });
          });
      })
      .catch((e) => setErr(String(e)));
  }, [period.era]);

  if (err) return <div className="loading">資料載入失敗：{err}</div>;
  if (!data || !geo) return <div className="loading">地圖準備中…</div>;
  // 這個時間軸還沒有的主題，退回勢力更迭
  const lens = lensAvailable(wanted, data.meta.topics) ? wanted : 'power';
  const pick = (l: Lens) => { rememberLens(l); history.replaceState(null, '', href(region.id, period.id, ...(l === 'power' ? [] : [l]))); window.dispatchEvent(new HashChangeEvent('hashchange')); };
  return <Player data={data} geo={geo} start={period.from ?? data.meta.start} lens={lens} onLens={pick}
    periods={siblings.length > 1 ? siblings : [period]} back={{ href: href(region.id, ...(lens === 'power' ? [] : [lens])), label: `${region.name}年代` }} />;
}

function Player({ data: full, geo, start, periods, back, lens, onLens }: {
  data: Data; geo: Geo; start: number; periods: Period[]; back: { href: string; label: string };
  lens: Lens; onLens: (l: Lens) => void;
}) {
  // 依主題篩選事件；事件多寡由孩子自己選（預設 meta.detail），只影響事件，版圖照常變化
  const [detail, setDetail] = useState<Detail>(() => initialDetail(full.meta.detail));
  const pickDetail = (d: Detail) => { rememberDetail(d); setDetail(d); };
  const lensEvents = useMemo(() => eventsForLens(full.events, lens, full.meta.topics, detail), [full, lens, detail]);
  // 點勢力一覽：只看和這個勢力有關的事件；版圖照常變化
  const [only, setOnly] = useState<string>();
  const onlyPolity = only ? full.polities.find((p) => p.id === only) : undefined;
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of lensEvents) for (const p of e.polities) m.set(p, (m.get(p) ?? 0) + 1);
    return m;
  }, [lensEvents]);
  const data = useMemo(() => ({ ...full, events: only ? lensEvents.filter((e) => e.polities.includes(only)) : lensEvents }), [full, lensEvents, only]);
  const changes = useMemo(() => changesOf(full, only), [full, only]);
  const [t, setT] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const [selected, setSelected] = useState<EventC>();
  const [dismissed, setDismissed] = useState<string>();
  const [highlight, setHighlight] = useState<string>();
  const tRef = useRef(t);
  // 換主題、事件多寡或勢力時，原本開著的事件卡可能已經不顯示
  useEffect(() => { setSelected(undefined); setDismissed(undefined); }, [lens, detail, only]);

  // 播放迴圈
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let nt = tRef.current + dt * BASE_RATE * speed * pace(data, tRef.current, lens === 'power', changes);
      if (nt >= data.meta.end) { nt = data.meta.end; setPlaying(false); }
      tRef.current = nt;
      setT(nt);
      // 播放中跳到上一個／下一個事件時，卡片照播放節奏收起，不會一直停在畫面上
      setSelected((e) => (e && cardExpired(data, e, nt, lens === 'power') ? undefined : e));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, data, lens, changes]);

  // 同一條時間軸掛在年代線的好幾格（例如大航海時代與鄭氏時期）：標題跟著播放時間換成當下那一格
  const begin = (p: Period) => p.from ?? p.start.y * 12;
  const now = [...periods].sort((a, b) => begin(a) - begin(b)).filter((p) => begin(p) <= t).pop() ?? periods[0];
  const { name: title, note } = now;

  const seek = (nt: number) => { tRef.current = nt; setT(nt); setSelected(undefined); };
  const auto = focusEvent(data, t, lens === 'power');
  const shown = selected ?? (auto && auto.id !== dismissed ? auto : undefined);

  const stepEvent = (dir: 1 | -1) => {
    const list = data.events.filter((e) => e.importance <= 2);
    const e = dir > 0 ? list.find((x) => x.t0 > t + 0.01) : [...list].reverse().find((x) => x.t0 < t - 0.3);
    if (e) { seek(e.t0 + 0.02); setSelected(e); }
  };

  return (
    <div className={`app lens-${lens}${isCultureLens(lens) ? ' culture' : ''}`}>
      <MapView data={data} geo={geo} t={t} focus={shown} follow={follow} lens={lens}
        onUserMove={() => setFollow(false)}
        onSelectEvent={(e) => { setSelected(e); setPlaying(false); }}
        highlight={highlight ?? (onlyPolity && t >= onlyPolity.t0 && t < onlyPolity.t1 ? only : undefined)} allEvents={full.events} />

      <a className="back" href={back.href}>◀ {back.label}</a>

      <header className="title">
        <h1>{title}{note && <small>（{note}）</small>}</h1>
        <LensTabs lens={lens} onPick={onLens} available={(l) => lensAvailable(l, full.meta.topics)} />
        <DetailTabs detail={detail} onPick={pickDetail} />
        {onlyPolity && (
          <button className="only-chip" onClick={() => setOnly(undefined)} title="看回所有勢力的事件">
            <i style={{ background: onlyPolity.color }} />只看：{polityLabel(onlyPolity, t)}<small>{data.events.length} 個事件</small><span aria-hidden>×</span>
          </button>
        )}
      </header>

      <Legend data={data} t={t} highlight={highlight} onHighlight={setHighlight} only={only} counts={counts} onOnly={setOnly} lens={lens} />

      {shown && <EventCard data={data} event={shown} onClose={() => { setSelected(undefined); setDismissed(shown.id); }} />}

      <Timeline data={data} t={t} playing={playing} speed={speed} follow={follow}
        onSeek={seek}
        onToggle={() => { setPlaying(!playing); if (!playing) setSelected(undefined); }}
        onSpeed={setSpeed}
        onStep={stepEvent}
        onFollow={setFollow}
        onSelectEvent={(e) => { seek(e.t0 + 0.02); setSelected(e); setPlaying(false); }} />
    </div>
  );
}

/** 要看多少事件：詳盡／適中／重要（說明只在滑鼠移上去時出現；只影響事件，版圖照常變化） */
function DetailTabs({ detail, onPick }: { detail: Detail; onPick: (d: Detail) => void }) {
  return (
    <div className="detail-tabs seg" role="group" aria-label="要看多少事件" title="要看多少事件">
      {DETAILS.map((d) => (
        <button key={d.id} className={detail === d.id ? 'on' : ''} title={`要看多少事件：${d.hint}`} onClick={() => onPick(d.id)}>{d.name}</button>
      ))}
    </div>
  );
}
