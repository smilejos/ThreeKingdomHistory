import { useEffect, useState } from 'react';
import type { WorldData } from './data/schema';
import { useRoute } from './lib/route';
import { WorldPage } from './pages/WorldPage';
import { RegionPage } from './pages/RegionPage';
import { EraPage } from './pages/EraPage';
import { ParallelPage } from './pages/ParallelPage';
import { PARALLEL, parallelRegions } from './lib/parallel';
import { initialLens } from './lib/lens';
import { SourcesButton } from './ui/SourcesButton';
import { useForm } from './lib/device';

/** 並排年代線 #/together；入口：世界地圖 #/ → 地區年代線 #/cn[/主題] → 朝代時間軸 #/cn/dong-han[/主題]（主題省略＝上次選的） */
export function App() {
  const route = useRoute();
  const mobile = useForm() !== 'desktop';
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

  const [rid, pid, lensSeg] = route;
  const region = world.regions.find((r) => r.id === rid && r.ready);
  const sources = <SourcesButton sources={world.sources} region={region?.id} />;
  const inEra = !!region && !!world.timelines[region.id]?.some((p) => p.id === pid && p.era);
  // 手機版朝代頁：資料來源收進 ☰ 選單
  return <>{page()}{!(mobile && inEra) && sources}</>;

  function page() {
    if (rid === PARALLEL && parallelRegions(world!).length > 1) return <ParallelPage world={world!} />;
    if (!region) return <WorldPage world={world!} />;
    const periods = world!.timelines[region.id] ?? [];
    const period = periods.find((p) => p.id === pid && p.era);
    // #/cn/tech：年代線也可以直接帶主題
    if (!period) return <RegionPage region={region} periods={periods} lens={initialLens(pid ?? lensSeg)} />;
    return <EraPage key={period.id} region={region} period={period} siblings={periods.filter((p) => p.era === period.era)} lens={initialLens(lensSeg)} sources={sources} />;
  }
}
