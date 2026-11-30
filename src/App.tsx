import { useEffect, useRef, useState } from 'react';
import { MapView, type Geo } from './map/MapView';
import { Timeline } from './ui/Timeline';
import { EventCard } from './ui/EventCard';
import { Legend } from './ui/Legend';
import { focusEvent, pace, type Data, type EventC } from './lib/state';
import { themeColor } from './theme';

const ERA = 'han-end';
/** 速度 1 時，每秒前進的月數 */
const BASE_RATE = 1.0;

export function App() {
  const [data, setData] = useState<Data>();
  const [geo, setGeo] = useState<Geo>();
  const [err, setErr] = useState<string>();

  useEffect(() => {
    const get = (p: string) => fetch(`./data/${p}`).then((r) => { if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); });
    Promise.all([get(`${ERA}.json`), get('geo/han140.json'), get('geo/base.json'), get('geo/relief.json')])
      .then(([d, units, base, relief]: [Data, Geo['units'], Geo['base'], Geo['relief']]) => {
        setData({ ...d, polities: d.polities.map((p) => ({ ...p, color: themeColor(p.color) })) });
        setGeo({ units, base, relief });
      })
      .catch((e) => setErr(String(e)));
  }, []);

  if (err) return <div className="loading">資料載入失敗：{err}</div>;
  if (!data || !geo) return <div className="loading">地圖準備中…</div>;
  return <Player data={data} geo={geo} />;
}

function Player({ data, geo }: { data: Data; geo: Geo }) {
  const [t, setT] = useState(data.meta.start);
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

      <header className="title">
        <h1>{data.meta.title}</h1>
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
