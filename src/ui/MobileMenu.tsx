import { useEffect, type ReactNode } from 'react';

/** 手機版 ☰ 選單：主題、事件多寡、播放設定、勢力一覽、資料來源都收在這裡 */
export function MobileMenu({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="m-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="m-menu" role="dialog" aria-label="選單">
        <button className="m-menu-close" onClick={onClose} aria-label="關閉選單">×</button>
        {children}
      </div>
    </div>
  );
}

export function MenuSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="m-sec"><h2>{title}</h2>{children}</section>;
}
