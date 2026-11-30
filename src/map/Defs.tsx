/** SVG 定義：手繪濾鏡、紙張紋理、海浪、斜線，以及兒童插畫風的圖示。 */
export function Defs({ stripes }: { stripes: [string, string][] }) {
  return (
    <defs>
      {/* 手繪邊緣：輕微抖動 */}
      <filter id="wobble" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      {/* 紙張顆粒 */}
      <filter id="paper" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="3" />
        <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.22  0 0 0 0.10 0" />
      </filter>
      <filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#5b4330" floodOpacity="0.35" />
      </filter>

      <pattern id="waves" width="46" height="22" patternUnits="userSpaceOnUse">
        <path d="M3 12 q5 -5 10 0 t10 0" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
      </pattern>
      <pattern id="unruled" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="9" height="9" fill="#E6D8B8" />
        <line x1="0" y1="0" x2="0" y2="9" stroke="#CDBB93" strokeWidth="3" />
      </pattern>
      {stripes.map(([a, b]) => (
        <pattern key={a + b} id={stripeId(a, b)} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="14" fill={a} />
          <rect x="7" width="7" height="14" fill={b} />
        </pattern>
      ))}

      {/* ── 圖示（以 0,0 為中心，約 20px）── */}
      <symbol id="i-city" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-8 9 V-2 h3 v-3 h2 v3 h6 v-3 h2 v3 h3 V9 Z" fill="#F8F1E0" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M-2 9 v-4 a2 2 0 0 1 4 0 v4" fill="#6B4F3A" />
      </symbol>
      <symbol id="i-capital" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-10 10 V-1 h3 v-3 h2 v3 h3 v-4 h4 v4 h3 v-3 h2 v3 h3 V10 Z" fill="#FFE8A3" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M-2.5 10 v-4.5 a2.5 2.5 0 0 1 5 0 v4.5" fill="#6B4F3A" />
        <path d="M0 -12 l1.6 3.2 3.4 .4 -2.5 2.3 .7 3.4 -3.2 -1.7 -3.2 1.7 .7 -3.4 -2.5 -2.3 3.4 -.4Z" fill="#F2B705" stroke="#6B4F3A" strokeWidth="1" />
      </symbol>
      <symbol id="i-pass" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-11 -3 Q0 -10 11 -3 Z" fill="#C0583A" stroke="#6B4F3A" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M-8 -3 V9 h5 V3 a3 3 0 0 1 6 0 V9 h5 V-3 Z" fill="#E9DCC0" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-fort" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-6 10 V-6 h2 v-3 h3 v3 h2 v-3 h3 v3 h2 V10 Z" fill="#E9DCC0" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="-1.5" y="-1" width="3" height="4" fill="#6B4F3A" />
      </symbol>
      <symbol id="i-ford" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-10 2 h20 l-4 6 h-12 Z" fill="#B98A5E" stroke="#6B4F3A" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M0 2 V-10 L8 -1 Z" fill="#FFF8E8" stroke="#6B4F3A" strokeWidth="1.3" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-battlefield" viewBox="-12 -12 24 24" overflow="visible">
        <g stroke="#6B4F3A" strokeWidth="1.4" strokeLinecap="round">
          <path d="M-8 -8 L6 6" stroke="#9AA5AE" strokeWidth="3" />
          <path d="M8 -8 L-6 6" stroke="#9AA5AE" strokeWidth="3" />
          <path d="M3 9 L9 3 M-3 9 L-9 3" strokeWidth="2.6" stroke="#8A5A3B" />
        </g>
      </symbol>
      <symbol id="i-hometown" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-9 0 L0 -8 L9 0" fill="#D9774B" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M-7 -1 V8 H7 V-1" fill="#FFF3DC" stroke="#6B4F3A" strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="-2" y="3" width="4" height="5" fill="#6B4F3A" />
      </symbol>
      <symbol id="i-crown" viewBox="-12 -12 24 24" overflow="visible">
        <path d="M-9 6 L-10 -6 L-4 -1 L0 -9 L4 -1 L10 -6 L9 6 Z" fill="#FFD23F" stroke="#7A5418" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="0" cy="2" r="1.8" fill="#E4572E" />
      </symbol>
      <symbol id="i-mountain" viewBox="-20 -16 40 32" overflow="visible">
        <path d="M-18 12 L-6 -8 L0 1 L6 -12 L19 12 Z" fill="#B7C48E" stroke="#7D6A4C" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M6 -12 L2 -5 L5 -6 L7 -3 L10 -6 Z" fill="#fff" />
        <path d="M-6 -8 L-9 -3 L-6 -4 L-4 -2 Z" fill="#fff" />
      </symbol>
      <symbol id="i-mountain-big" viewBox="-20 -16 40 32" overflow="visible">
        <path d="M-18 12 L-5 -10 L1 -1 L7 -13 L19 12 Z" fill="#C9C1A9" stroke="#7D6A4C" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M7 -13 L2 -4 L5 -5 L8 -2 L11 -6 Z M-5 -10 L-9 -3 L-5 -4 L-3 -2 Z" fill="#fff" />
      </symbol>
      <symbol id="i-swords" viewBox="-12 -12 24 24" overflow="visible">
        <circle r="11" fill="#FFF3D6" stroke="#C0392B" strokeWidth="2" />
        <g strokeLinecap="round">
          <path d="M-6 -6 L5 5 M6 -6 L-5 5" stroke="#5D6D7E" strokeWidth="2.6" />
          <path d="M2 7 L7 2 M-2 7 L-7 2" stroke="#8A5A3B" strokeWidth="2.4" />
        </g>
      </symbol>
    </defs>
  );
}

export const stripeId = (a: string, b: string) => `st-${a.slice(1)}-${b.slice(1)}`;
