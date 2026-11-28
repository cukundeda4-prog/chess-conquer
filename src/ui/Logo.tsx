export function Chess2Logo({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  const w = size === 'lg' ? 460 : 240;
  const h = size === 'lg' ? 114 : 62;
  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 480 116"
      className={size === 'lg' ? 'animate-logo-bounce drop-shadow-[0_6px_0_#141414] max-w-full h-auto' : 'max-w-full h-auto'}
      role="img"
      aria-label="CHESS CONQUER"
    >
      {/* Thick ink backing */}
      <rect x="12" y="14" width="456" height="88" rx="18" fill="#141414" />
      <rect x="8" y="8" width="456" height="88" rx="18" fill="#FFFBF0" stroke="#141414" strokeWidth="5" />

      {/* Checker accent bar */}
      <g clipPath="url(#logoClip)">
        <defs>
          <clipPath id="logoClip">
            <rect x="10" y="10" width="452" height="84" rx="15" />
          </clipPath>
        </defs>
        <rect x="10" y="10" width="24" height="42" fill="#FFE066" />
        <rect x="10" y="52" width="24" height="42" fill="#FCC419" />
        <rect x="34" y="10" width="24" height="42" fill="#FCC419" />
        <rect x="34" y="52" width="24" height="42" fill="#FFE066" />
        <line x1="58" y1="10" x2="58" y2="94" stroke="#141414" strokeWidth="4" />
      </g>

      {/* Knight icon inside left checker tile */}
      <path
        d="M22 73 C23 55 27 43 32 35 L37 39 L47 46 L43 53 L36 50 C36 58 40 65 45 73 Z"
        fill="#FFFBF0"
        stroke="#141414"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <circle cx="38" cy="44" r="2" fill="#141414" />

      {/* CHESS wordmark */}
      <text
        x="156"
        y="69"
        textAnchor="middle"
        fontFamily="'Lilita One', cursive, sans-serif"
        fontSize="52"
        fontWeight="700"
        fill="#141414"
        letterSpacing="1.5"
      >
        CHESS
      </text>

      {/* Bold crimson CONQUER badge */}
      <g transform="translate(244, 19)">
        <rect x="0" y="0" width="206" height="66" rx="12" fill="#FF595E" stroke="#141414" strokeWidth="4" />
        <text
          x="103"
          y="47"
          textAnchor="middle"
          fontFamily="'Lilita One', cursive, sans-serif"
          fontSize="40"
          fill="#FFFBF0"
          stroke="#141414"
          strokeWidth="2.2"
          letterSpacing="1"
        >
          CONQUER
        </text>
      </g>
    </svg>
  );
}

export const ChessConquerLogo = Chess2Logo;
