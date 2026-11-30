/**
 * 畫面主題：歷史戰略地圖風（深色海、古紙陸地、水墨山、漆金面板）。
 * 地圖上的顏色集中在這裡；面板顏色在 styles.css 的 :root 變數。
 * 勢力顏色不改資料，載入後經 themeColor() 統一轉換（降彩度、壓暗）。
 */
export const M = {
  seaIn: '#2B4459',
  seaOut: '#122030',
  waveLine: '#8FAFC6',
  coastGlow: '#5C7E96',
  land: '#DED0AA',
  coast: '#2A2118',
  unitMesh: '#2A2118',
  lake: '#5A7F96',
  lakeEdge: '#2F4A5E',
  river: '#3F6B87',
  riverMinor: '#55809B',
  border: '#1C1712',
  borderGold: '#E6CF8F',
  unruledA: '#CDBE97',
  unruledB: '#B5A47B',
  ink: '#1C1712',
  wood: '#2A1E14',
  gold: '#D9B44A',
  goldDark: '#4A3410',
  cream: '#F4E9CC',
  seal: '#9E2B25',
} as const;

/** 把資料裡的亮色系勢力顏色，轉成較沉穩的戰略地圖配色。 */
export function themeColor(hex: string) {
  const [h, s, l] = toHsl(hex);
  return fromHsl(h, Math.min(0.66, s * 0.9), 0.05 + l * 0.75);
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
