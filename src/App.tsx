import { useEffect, useState } from 'react';
import type { WorldData } from './data/schema';
import { useRoute } from './lib/route';
import { WorldPage } from './pages/WorldPage';
import { RegionPage } from './pages/RegionPage';
import { EraPage } from './pages/EraPage';

/** 入口：世界地圖 #/ → 地區年代線 #/cn → 朝代時間軸 #/cn/dong-han */
export function App() {
  const route = useRoute();
  const [world, setWorld] = useState<WorldData>();
  const [err, setErr] = useState<string>();

  useEffect(() => {
    fetch('./data/world.json')
      .then((r) => { if (!r.ok) throw new Error(`world.json ${r.status}`); return r.json(); })
      .then(setWorld)
      .catch((e) => setErr(String(e)));
  }, []);

  if (err) return <div className="loading">資料載入失敗：{err}</div>;
  if (!world) return <div className="loading">地圖準備中…</div>;

  const [rid, pid] = route;
  const region = world.regions.find((r) => r.id === rid && r.ready);
  if (!region) return <WorldPage world={world} />;
  const periods = world.timelines[region.id] ?? [];
  const period = periods.find((p) => p.id === pid && p.era);
  if (!period) return <RegionPage region={region} periods={periods} />;
  return <EraPage key={period.id} region={region} period={period} />;
}
