import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';

function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = navigator.maxTouchPoints > 0;
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) <= 900;
  return uaMobile || ((coarsePointer || hasTouch) && smallScreen);
}

export function MobileLandscapeGate() {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const evaluate = () => {
      const mobile = isMobileTouchDevice();
      const portrait = window.innerHeight > window.innerWidth;
      setBlocked(mobile && portrait);
    };
    evaluate();
    window.addEventListener('resize', evaluate);
    window.addEventListener('orientationchange', evaluate);
    return () => {
      window.removeEventListener('resize', evaluate);
      window.removeEventListener('orientationchange', evaluate);
    };
  }, []);

  if (!blocked) return null;

  const tryLockLandscape = () => {
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    orient?.lock?.('landscape').catch(() => {});
  };

  return (
    <div
      data-testid="rotate-landscape-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Rotate to Landscape"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#55A9D3] p-6 text-center"
    >
      <div className="cartoon-panel max-w-sm rounded-3xl p-6 text-[#141414] flex flex-col items-center gap-4">
        <div className="w-20 h-20 rounded-2xl border-3 border-[#141414] bg-[#FFD43B] flex items-center justify-center shadow-[0_4px_0_#141414]">
          <RotateCw className="w-10 h-10 animate-spin" style={{ animationDuration: '4s' }} />
        </div>
        <h2 className="font-display text-3xl leading-tight">Rotate to Landscape</h2>
        <p className="text-sm font-bold text-[#141414]/80 leading-relaxed">
          Chess Conquer is designed for landscape mode on mobile. Please turn your phone sideways to play!
        </p>
        <button
          type="button"
          onClick={tryLockLandscape}
          className="cartoon-btn rounded-xl bg-[#8CE94C] px-5 py-2.5 font-display text-lg"
        >
          Switch to Landscape
        </button>
        <span className="text-[11px] font-extrabold text-[#141414]/60">Made by Afko Studios</span>
      </div>
    </div>
  );
}
