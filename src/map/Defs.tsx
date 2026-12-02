import { M } from '../theme';

/** SVG 定義：筆觸濾鏡、古紙紋理、海紋、斜紋，以及戰略地圖風的圖示。 */
export function Defs({ stripes, k }: { stripes: [string, string][]; k: number }) {
  return (
    <defs>
      {/* 墨線邊緣：極輕微的抖動，像毛筆描線 */}
      <filter id="wobble" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      {/* 古紙：細顆粒＋大塊斑駁 */}
      <filter id="paper" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="3" result="fine" />
        <feColorMatrix in="fine" values="0 0 0 0 0.20  0 0 0 0 0.15  0 0 0 0 0.08  0 0 0 0.13 0" result="grain" />
        <feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="4" seed="11" result="big" />
        <feColorMatrix in="big" values="0 0 0 0 0.25  0 0 0 0 0.18  0 0 0 0 0.08  0 0 0 0.32 -0.06" result="mottle" />
        <feMerge><feMergeNode in="mottle" /><feMergeNode in="grain" /></feMerge>
      </filter>
      <filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#000" floodOpacity="0.5" />
      </filter>

      <radialGradient id="sea-g" cx="0.55" cy="0.45" r="0.85">
        <stop offset="0" stopColor={M.seaIn} />
        <stop offset="1" stopColor={M.seaOut} />
      </radialGradient>
      <radialGradient id="vignette" cx="0.5" cy="0.45" r="0.75">
        <stop offset="0.6" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#0A0806" stopOpacity="0.5" />
      </radialGradient>
      <linearGradient id="mtn-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#36402F" stopOpacity="0.95" />
        <stop offset="1" stopColor="#6F7A5E" stopOpacity="0.1" />
      </linearGradient>

      {/* 海紋：古地圖的細波線 */}
      <pattern id="waves" width="40" height="14" patternUnits="userSpaceOnUse" patternTransform={`scale(${1 / k})`}>
        <g fill="none" stroke={M.waveLine} strokeOpacity="0.16" strokeWidth="0.9" strokeLinecap="round">
          <path d="M0 4 q5 -3 10 0 t10 0 t10 0 t10 0" />
          <path d="M-10 11 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0" />
        </g>
      </pattern>
      <pattern id="unruled" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="9" height="9" fill={M.unruledA} />
        <line x1="0" y1="0" x2="0" y2="9" stroke={M.unruledB} strokeWidth="2.4" />
      </pattern>
      {stripes.map(([a, b]) => (
        <pattern key={a + b} id={stripeId(a, b)} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="14" fill={a} />
          <rect x="7" width="7" height="14" fill={b} />
        </pattern>
      ))}

      {/* ── 圖示（以 0,0 為中心，約 20px）── */}
      {/* 城：俯視的方城，四角角樓 */}
      <symbol id="i-city" viewBox="-12 -12 24 24" overflow="visible">
        <rect x="-7.5" y="-7.5" width="15" height="15" fill="#E9DDBB" stroke={M.ink} strokeWidth="1.8" />
        <rect x="-2.6" y="-2.6" width="5.2" height="5.2" fill={M.ink} />
        <path d="M-9.5 -9.5 h4 v4 h-4Z M5.5 -9.5 h4 v4 h-4Z M-9.5 5.5 h4 v4 h-4Z M5.5 5.5 h4 v4 h-4Z" fill={M.ink} />
      </symbol>
      {/* 都城：金色重城，朱紅宮城 */}
      <symbol id="i-capital" viewBox="-12 -12 24 24" overflow="visible">
        <rect x="-9" y="-9" width="18" height="18" fill={M.gold} stroke={M.ink} strokeWidth="1.8" />
        <rect x="-5" y="-5" width="10" height="10" fill="none" stroke={M.ink} strokeWidth="1.2" />
        <rect x="-2.8" y="-2.8" width="5.6" height="5.6" fill={M.seal} />
        <path d="M-11 -11 h4.5 v4.5 h-4.5Z M6.5 -11 h4.5 v4.5 h-4.5Z M-11 6.5 h4.5 v4.5 h-4.5Z M6.5 6.5 h4.5 v4.5 h-4.5Z" fill={M.ink} />
      </symbol>
      {/* 關：城門樓 */}
      <symbol id="i-pass" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-12 -4 Q-6 -6 0 -10 Q6 -6 12 -4 L9 -2 H-9 Z" fill="#2B2620" />
        <rect x="-6.5" y="-2" width="13" height="4.5" fill="#D9C9A0" stroke={M.ink} strokeWidth="1.1" />
        <path d="M-9 2.5 H9 V10 H3 V6.5 A3 3 0 0 0 -3 6.5 V10 H-9 Z" fill="#B8A57A" stroke={M.ink} strokeWidth="1.4" strokeLinejoin="round" />
      </symbol>
      {/* 營寨：箭樓 */}
      <symbol id="i-fort" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-8 -5 L0 -11 L8 -5 Z" fill="#2B2620" />
        <path d="M-6 -5 H6 V10 H-6 Z" fill="#CDBB8F" stroke={M.ink} strokeWidth="1.5" />
        <path d="M-6 1 H6 M0 -5 V10" stroke={M.ink} strokeWidth="1" />
      </symbol>
      {/* 渡口：舟 */}
      <symbol id="i-ford" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-11 2 h22 l-4 6 h-14 Z" fill="#3A2A1C" stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M0 2 V-10 L7 -1 Z" fill="#E9DDBB" stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
      </symbol>
      {/* 古戰場：交叉長戟 */}
      <symbol id="i-battlefield" viewBox="-12 -12 24 24" overflow="visible">
        <g stroke={M.ink} strokeLinecap="round">
          <path d="M-9 -9 L8 8 M9 -9 L-8 8" strokeWidth="2" />
          <path d="M-9 -9 l5 1 M-9 -9 l1 5 M9 -9 l-5 1 M9 -9 l-1 5" strokeWidth="1.6" />
        </g>
      </symbol>
      {/* 考古遺址：三足青銅鼎 */}
      <symbol id="i-site" viewBox="-12 -12 24 24" overflow="visible">
        <circle r="11" fill="#F3E6C4" stroke={M.ink} strokeWidth="1.4" />
        <path d="M-7 -6 H7 Q7 3 0 4 Q-7 3 -7 -6 Z" fill="#6E8B6A" stroke={M.ink} strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M-5 -6 V-9 M5 -6 V-9" stroke={M.ink} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M-4 3 L-5 8 M0 4 V8 M4 3 L5 8" stroke={M.ink} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M-4.5 -2.5 H4.5" stroke="#3E5A3B" strokeWidth="1" />
      </symbol>
      {/* 故鄉：民居 */}
      <symbol id="i-hometown" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-10 -1 Q-4 -3 0 -8 Q4 -3 10 -1 Z" fill="#2B2620" />
        <path d="M-7 -1 V8 H7 V-1" fill="#E9DDBB" stroke={M.ink} strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="-2" y="3" width="4" height="5" fill={M.ink} />
      </symbol>
      {/* 皇帝：冕冠 */}
      <symbol id="i-crown" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-11 -8 H11 L10 -4.5 H-10 Z" fill={M.gold} stroke={M.goldDark} strokeWidth="1.2" strokeLinejoin="round" />
        <g stroke={M.gold} strokeWidth="1.3" strokeLinecap="round">
          <path d="M-9 -4.5 V1 M-6.5 -4.5 V2 M6.5 -4.5 V2 M9 -4.5 V1" />
        </g>
        <g fill={M.seal}><circle cx="-9" cy="2" r="1.3" /><circle cx="-6.5" cy="3" r="1.3" /><circle cx="6.5" cy="3" r="1.3" /><circle cx="9" cy="2" r="1.3" /></g>
        <path d="M-5 -4.5 H5 V6 Q0 9 -5 6 Z" fill={M.ink} stroke={M.gold} strokeWidth="1.2" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-mountain" viewBox="-20 -16 40 32" overflow="visible">
        <path d="M-18 12 Q-11 2 -6 -8 Q-3 -3 0 1 Q3 -6 6 -12 Q12 0 19 12 Z" fill="url(#mtn-g)" />
        <path d="M-18 12 Q-11 2 -6 -8 Q-3 -3 0 1 Q3 -6 6 -12 Q12 0 19 12" fill="none" stroke="#24261D" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6 -12 Q4.5 -4 8 4 M-6 -8 Q-7.5 -2 -4 5" fill="none" stroke="#24261D" strokeWidth="0.8" strokeOpacity="0.55" strokeLinecap="round" />
      </symbol>
      {/* 戰役：朱紅底、金框的交叉劍徽 */}
      <symbol id="i-swords" viewBox="-12 -12 24 24" overflow="visible">
        <circle r="11" fill="#7A1F1A" stroke={M.gold} strokeWidth="1.8" />
        <g strokeLinecap="round">
          <path d="M-6 -6 L5 5 M6 -6 L-5 5" stroke={M.cream} strokeWidth="2.4" />
          <path d="M2 7 L7 2 M-2 7 L-7 2" stroke={M.gold} strokeWidth="2.2" />
        </g>
      </symbol>

      {/* ── 主題鏡頭的事件圖示（畫在圓形底章上，墨線風格）── */}
      {/* 作品：展開的卷軸 */}
      <symbol id="i-work" viewBox="-12 -12 24 24" overflow="visible">
        <rect x="-7" y="-8" width="14" height="16" fill={M.cream} stroke={M.ink} strokeWidth="1.5" />
        <rect x="-9.5" y="-9.5" width="19" height="3" rx="1.5" fill="#7A4A26" stroke={M.ink} strokeWidth="1.1" />
        <rect x="-9.5" y="6.5" width="19" height="3" rx="1.5" fill="#7A4A26" stroke={M.ink} strokeWidth="1.1" />
        <path d="M3.5 -4 V4 M0 -4 V3 M-3.5 -4 V2" stroke={M.ink} strokeWidth="1.3" strokeLinecap="round" />
      </symbol>
      {/* 思想與宗教：蓮花 */}
      <symbol id="i-belief" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M0 -9 C4 -4 4 2 0 6 C-4 2 -4 -4 0 -9Z" fill="#E7B8C8" stroke={M.ink} strokeWidth="1.3" />
        <path d="M-1 6 C-7 4 -10 -1 -9 -4 C-5 -3 -2 0 -1 6Z M1 6 C7 4 10 -1 9 -4 C5 -3 2 0 1 6Z" fill="#D58FA8" stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-8 8.5 H8" stroke={M.ink} strokeWidth="1.6" strokeLinecap="round" />
      </symbol>
      {/* 發明與技術：齒輪 */}
      <symbol id="i-invention" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-1.6 -10 h3.2 l0.6 2.6 l2.4 1 l2.3 -1.4 l2.3 2.3 l-1.4 2.3 l1 2.4 l2.6 0.6 v3.2 l-2.6 0.6 l-1 2.4 l1.4 2.3 l-2.3 2.3 l-2.3 -1.4 l-2.4 1 l-0.6 2.6 h-3.2 l-0.6 -2.6 l-2.4 -1 l-2.3 1.4 l-2.3 -2.3 l1.4 -2.3 l-1 -2.4 l-2.6 -0.6 v-3.2 l2.6 -0.6 l1 -2.4 l-1.4 -2.3 l2.3 -2.3 l2.3 1.4 l2.4 -1 Z"
          fill="#9FB7B0" stroke={M.ink} strokeWidth="1.3" strokeLinejoin="round" />
        <circle r="3.2" fill={M.cream} stroke={M.ink} strokeWidth="1.3" />
      </symbol>
      {/* 工程與建築：塔 */}
      <symbol id="i-building" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M0 -11 V-8" stroke={M.ink} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M-5 -5 L0 -8 L5 -5 Z M-7 0 L0 -4 L7 0 Z M-9 5 L0 1 L9 5 Z" fill="#6E4A2E" stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-3 -5 H3 V-3.5 H-3Z M-4.5 0 H4.5 V1.5 H-4.5Z M-6 5 H6 V10 H-6Z" fill="#D8C7A0" stroke={M.ink} strokeWidth="1" />
      </symbol>
      {/* 天文、曆法、醫學：渾儀（星與環） */}
      <symbol id="i-science" viewBox="-12 -12 24 24" overflow="visible">
        <ellipse rx="9.5" ry="4" fill="none" stroke={M.ink} strokeWidth="1.4" transform="rotate(-25)" />
        <ellipse rx="9.5" ry="4" fill="none" stroke="#7A5A1E" strokeWidth="1.2" transform="rotate(35)" />
        <path d="M0 -5.5 L1.6 -1.6 L5.5 0 L1.6 1.6 L0 5.5 L-1.6 1.6 L-5.5 0 L-1.6 -1.6 Z" fill={M.gold} stroke={M.ink} strokeWidth="1" strokeLinejoin="round" />
      </symbol>
      {/* 交流與旅行：帆船 */}
      <symbol id="i-journey" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-10 3 h20 l-4 5.5 h-12 Z" fill="#6E4A2E" stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-1 3 V-10 L8 1 Z" fill={M.cream} stroke={M.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-2 -6 L-8 1 H-2Z" fill="#C9A86A" stroke={M.ink} strokeWidth="1" strokeLinejoin="round" />
      </symbol>
      {/* 一般大事（建國、改革等）：朱印 */}
      <symbol id="i-event" viewBox="-12 -12 24 24" overflow="visible">
        <rect x="-8" y="-8" width="16" height="16" rx="2" fill={M.seal} stroke={M.ink} strokeWidth="1.3" />
        <rect x="-5.5" y="-5.5" width="11" height="11" fill="none" stroke={M.cream} strokeWidth="1.2" />
        <path d="M-3 -2 H3 M0 -4 V4 M-3 2.5 H3" stroke={M.cream} strokeWidth="1.3" strokeLinecap="round" />
      </symbol>
    </defs>
  );
}

export const stripeId = (a: string, b: string) => `st-${a.slice(1)}-${b.slice(1)}`;
