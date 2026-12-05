import { useSyncExternalStore } from 'react';

/**
 * 版面種類：
 * - desktop：原本的電腦版（平板橫放也用這個）
 * - portrait：手機直放、平板直放——事件卡從下方出現，時間軸獨占一整行
 * - landscape：手機橫放——事件卡在右側，時間軸壓成一條
 * 手機版的樣式都在 mobile.css，並且都以 html.mobile 開頭，所以不會影響電腦版。
 */
export type Form = 'desktop' | 'portrait' | 'landscape';

const LANDSCAPE = window.matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 500px)');
const PORTRAIT = window.matchMedia('(max-width: 700px), (pointer: coarse) and (orientation: portrait) and (max-width: 1100px)');

const read = (): Form => (LANDSCAPE.matches ? 'landscape' : PORTRAIT.matches ? 'portrait' : 'desktop');

function apply() {
  const f = read(), c = document.documentElement.classList;
  c.toggle('mobile', f !== 'desktop');
  c.toggle('m-portrait', f === 'portrait');
  c.toggle('m-landscape', f === 'landscape');
}
// 在第一次繪製前就掛上類別，畫面不會先閃一下電腦版
apply();

function subscribe(cb: () => void) {
  const on = () => { apply(); cb(); };
  for (const q of [LANDSCAPE, PORTRAIT]) q.addEventListener('change', on);
  return () => { for (const q of [LANDSCAPE, PORTRAIT]) q.removeEventListener('change', on); };
}

export const useForm = () => useSyncExternalStore(subscribe, read);

/** 手機版地圖可以用的範圍（px）：避開標題列、事件卡、時間軸。數字要和 mobile.css 的面板尺寸一致 */
export function mapBox(form: Form, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  if (form === 'landscape') return { x0: 10, y0: 12, x1: w - 320, y1: h - 72 };
  // 直放：下方保留時間軸（118）和收合的事件卡（約 140）
  return { x0: 8, y0: 70, x1: w - 8, y1: Math.max(260, h - 268) };
}
