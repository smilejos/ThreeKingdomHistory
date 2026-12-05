import { useEffect, useRef, useState } from 'react';
import type { WorldData } from '../data/schema';

/** 右上角「資料來源」按鈕：每個頁面都有，內容來自 data/world/sources.yaml；目前地區相關的排前面 */
export function SourcesButton({ sources, region }: { sources: WorldData['sources']; region?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  // 和目前地區有關的放前面；只屬於其他地區的放最後
  const rank = (s: WorldData['sources'][number]) => !s.regions ? 1 : region && s.regions.includes(region) ? 0 : 2;
  const list = [...sources].sort((a, b) => rank(a) - rank(b));
  return (
    <div className="sources" ref={ref}>
      <button className="sources-btn" onClick={() => setOpen(!open)} aria-expanded={open} title="這個地圖用了哪些資料">ⓘ<span className="src-text"> 資料來源</span></button>
      {open && (
        <div className="sources-panel" role="dialog" aria-label="資料來源">
          <button className="card-close" onClick={() => setOpen(false)} aria-label="關閉">×</button>
          <h2>資料來源</h2>
          <ul>
            {list.map((s) => (
              <li key={s.id}>
                <b>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</b>
                <span className="src-use">{s.use}</span>
                <span className="src-license">授權：{s.license}{s.note && `；${s.note}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
