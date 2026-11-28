import type { BuildingType, PieceType } from '../engine/types';

export function PieceSvgIcon({
  type,
  color = '#FFD43B',
  size = 28,
}: {
  type: PieceType | BuildingType;
  color?: string;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" className="shrink-0" aria-hidden="true">
      {type === 'soldier' && (
        <g fill={color} stroke="#141414" strokeWidth="2.4" strokeLinejoin="round">
          <circle cx="18" cy="11" r="5" />
          <path d="M10 31 C11 21 13 18 15 16 L21 16 C23 18 25 21 26 31 Z" />
        </g>
      )}
      {type === 'knight' && (
        <g fill={color} stroke="#141414" strokeWidth="2.4" strokeLinejoin="round">
          <path d="M9 31 C10 18 14 10 17 5 L22 9 L29 14 L26 19 L21 17 C21 22 24 26 27 31 Z" />
          <circle cx="21" cy="13" r="1.5" fill="#141414" stroke="none" />
        </g>
      )}
      {type === 'bishop' && (
        <g fill={color} stroke="#141414" strokeWidth="2.4" strokeLinejoin="round">
          <circle cx="18" cy="6" r="2.8" />
          <path d="M10 31 C11 19 14 12 18 9 C22 12 25 19 26 31 Z" />
          <line x1="15" y1="16" x2="21" y2="21" />
        </g>
      )}
      {type === 'rook' && (
        <path
          d="M10 31 L11.5 16 L9 16 L9 8 L13.5 8 L13.5 11.5 L16 11.5 L16 8 L20 8 L20 11.5 L22.5 11.5 L22.5 8 L27 8 L27 16 L24.5 16 L26 31 Z"
          fill={color}
          stroke="#141414"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
      )}
      {type === 'queen' && (
        <g fill={color} stroke="#141414" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M9 31 L6 13 L12 19 L13 9 L18 16 L18 7 L23 9 L24 19 L30 13 L27 31 Z" />
          <circle cx="6" cy="11" r="1.8" />
          <circle cx="13" cy="8" r="1.8" />
          <circle cx="18" cy="6" r="1.8" />
          <circle cx="23" cy="8" r="1.8" />
          <circle cx="30" cy="11" r="1.8" />
        </g>
      )}
      {type === 'builder' && (
        <g fill={color} stroke="#141414" strokeWidth="2.3" strokeLinejoin="round">
          <path d="M8 19 A10 10 0 0 1 28 19 Z" />
          <rect x="6" y="19" width="24" height="4" rx="1" />
          <rect x="14" y="23" width="8" height="8" rx="1" />
        </g>
      )}
      {type === 'boat' && (
        <g stroke="#141414" strokeWidth="2.3" strokeLinejoin="round">
          <path d="M4 18 L32 18 Q28 30 18 30 Q8 30 4 18 Z" fill="#9C6639" />
          <rect x="9" y="20" width="18" height="4" fill={color} />
        </g>
      )}
      {type === 'dragon' && (
        <g fill={color} stroke="#141414" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M6 16 L13 8 L18 13 L21 6 L25 10 L30 15 L25 19 L26 31 L10 31 L12 21 Z" />
          <circle cx="22" cy="13" r="1.4" fill="#141414" stroke="none" />
        </g>
      )}
      {type === 'nuke' && (
        <g fill={color} stroke="#141414" strokeWidth="2.3" strokeLinejoin="round">
          <ellipse cx="18" cy="20" rx="7" ry="10" />
          <path d="M12 7 L24 7 L21 12 L15 12 Z" />
          <circle cx="18" cy="20" r="2.5" fill="#141414" stroke="none" />
        </g>
      )}
      {type === 'portal' && (
        <g stroke="#141414" strokeWidth="2.3">
          <circle cx="18" cy="18" r="11" fill="#B14AED" />
          <circle cx="19" cy="17" r="6" fill="#E599F7" />
        </g>
      )}
      {type === 'spider' && (
        <g fill={color} stroke="#141414" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 15 L6 11 M12 18 L5 18 M12 22 L6 27 M24 15 L30 11 M24 18 L31 18 M24 22 L30 27" />
          <circle cx="18" cy="13" r="4" />
          <circle cx="18" cy="22" r="6" />
        </g>
      )}
      {type === 'snake' && (
        <path
          d="M9 29 C6 22 25 24 23 17 C21 11 13 14 16 7 L22 8 L20 12 C18 15 28 15 27 23 C26 30 14 31 9 29 Z"
          fill={color}
          stroke="#141414"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}
      {type === 'airplane' && (
        <path
          d="M18 4 L21 14 L32 19 L32 23 L21 21 L20 27 L25 31 L18 29 L11 31 L16 27 L15 21 L4 23 L4 19 L15 14 Z"
          fill={color}
          stroke="#141414"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      )}
      {type === 'catapult' && (
        <g fill={color} stroke="#141414" strokeWidth="2.2" strokeLinejoin="round">
          <rect x="8" y="20" width="20" height="6" rx="1" />
          <line x1="17" y1="21" x2="10" y2="9" />
          <circle cx="9" cy="8" r="3.5" />
          <circle cx="12" cy="28" r="3.2" />
          <circle cx="24" cy="28" r="3.2" />
        </g>
      )}
      {type === 'farm' && (
        <g stroke="#141414" strokeWidth="2.2" strokeLinejoin="round">
          <rect x="8" y="17" width="20" height="13" fill="#FFF9EC" />
          <path d="M5 18 L18 6 L31 18 Z" fill={color} />
          <rect x="15" y="22" width="6" height="8" fill="#6E472B" />
        </g>
      )}
      {type === 'dock' && (
        <g stroke="#141414" strokeWidth="2" strokeLinejoin="round">
          <rect x="7" y="6" width="4" height="24" fill="#9C6639" />
          <rect x="25" y="6" width="4" height="24" fill="#9C6639" />
          <rect x="6" y="10" width="24" height="4" fill="#C68B59" />
          <rect x="6" y="17" width="24" height="4" fill="#C68B59" />
          <rect x="6" y="24" width="24" height="4" fill="#C68B59" />
          <circle cx="18" cy="19" r="3.5" fill={color} />
        </g>
      )}
      {type === 'bridge' && (
        <g stroke="#141414" strokeWidth="2" strokeLinejoin="round">
          <rect x="4" y="12" width="28" height="12" fill="#C68B59" />
          <line x1="11" y1="12" x2="11" y2="24" />
          <line x1="18" y1="12" x2="18" y2="24" />
          <line x1="25" y1="12" x2="25" y2="24" />
          <rect x="4" y="10" width="28" height="3" fill="#8F5B32" />
          <rect x="4" y="23" width="28" height="3" fill="#8F5B32" />
        </g>
      )}
      {type === 'capital' && (
        <g stroke="#141414" strokeWidth="2.2" strokeLinejoin="round">
          <rect x="6" y="16" width="24" height="14" fill="#FFF6DF" />
          <path d="M4 17 L18 6 L32 17 Z" fill={color} />
          <path d="M13 13 L13 9 L16 11 L18 8 L20 11 L23 9 L23 13 Z" fill="#FFD43B" />
        </g>
      )}
    </svg>
  );
}
