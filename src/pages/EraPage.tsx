import { useEffect, useMemo, useRef, useState } from 'react';
import { MapView, type Geo } from '../map/MapView';
import { Timeline } from '../ui/Timeline';
import { EventCard } from '../ui/EventCard';
import { Legend } from '../ui/Legend';
import { focusEvent, pace, type Data, type EventC } from '../lib/state';
import { href, useDocTitle } from '../lib/route';
import { themeColor } from '../theme';
import type { WorldData } from '../data/schema';

/** 速度 1 時，每秒前進的月數 */
const BASE_RATE = 1.0;

type Region = WorldData['regions'][number];
type Period = WorldData['timelines'][string][number];

export function EraPage({ region, period }: { region: Region; period: Period }) {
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
  return <Player data={data} geo={geo} start={period.from ?? data.meta.start}
    title={period.name} note={period.note} back={{ href: href(region.id), label: `${region.name}年代` }} />;
}

function Player({ data: full, geo, start, title, note, back }: {
  data: Data; geo: Geo; start: number; title: string; note?: string; back: { href: string; label: string };
}) {
  // 呈現的顆粒度：只顯示重要度在 meta.detail 以內的事件（版圖照常變化）
  const data = useMemo(() => ({ ...full, events: full.events.filter((e) => e.importance <= full.meta.detail) }), [full]);
  const [t, setT] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const [selected, setSelected] = useState<EventC>();
  const [dismissed, setDismissed] = useState<string>();
  const [highlight, setHighlight] = useState<string>();
  const tRef = useRef(t);

  // 播放迴圈
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let nt = tRef.current + dt * BASE_RATE * speed * pace(data, tRef.current);
      if (nt >= data.meta.end) { nt = data.meta.end; setPlaying(false); }
      tRef.current = nt;
      setT(nt);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, data]);

  const seek = (nt: number) => { tRef.current = nt; setT(nt); setSelected(undefined); };
  const auto = focusEvent(data, t);
  const shown = selected ?? (auto && auto.id !== dismissed ? auto : undefined);

  const stepEvent = (dir: 1 | -1) => {
    const list = data.events.filter((e) => e.importance <= 2);
    const e = dir > 0 ? list.find((x) => x.t0 > t + 0.01) : [...list].reverse().find((x) => x.t0 < t - 0.3);
    if (e) { seek(e.t0 + 0.02); setSelected(e); }
  };

  return (
    <div className="app">
      <MapView data={data} geo={geo} t={t} focus={shown} follow={follow}
        onUserMove={() => setFollow(false)}
        onSelectEvent={(e) => { setSelected(e); setPlaying(false); }}
        highlight={highlight} />

      <a className="back" href={back.href}>◀ {back.label}</a>

      <header className="title">
        <h1>{title}{note && <small>（{note}）</small>}</h1>
      </header>

      <Legend data={data} t={t} highlight={highlight} onHighlight={setHighlight} />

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
