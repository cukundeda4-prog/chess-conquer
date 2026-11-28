import { useEffect, useRef } from 'react';
import { BookOpen, Film, Globe, Hammer, Play, Settings, Users } from 'lucide-react';
import { getLegalMovesForPiece } from '../engine/pieces';
import { applyAction, getActivePlayer } from '../engine/rules';
import { createDefaultSetup, createGameState } from '../engine/state';
import { BoardRenderer } from '../render/boardRenderer';
import { TILE_SIZE, type Camera } from '../render/camera';
import { useGameStore } from '../store/useGameStore';
import { ChessConquerLogo } from './Logo';
import { SettingsModal } from './SettingsModal';

export function MainMenu() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const setScreen = useGameStore((s) => s.setScreen);
  const quickStartSingleplayer = useGameStore((s) => s.quickStartSingleplayer);
  const showSettings = useGameStore((s) => s.showSettings);
  const setShowSettings = useGameStore((s) => s.setShowSettings);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSettings) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        quickStartSingleplayer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickStartSingleplayer, showSettings]);

  // Live drifting island diorama background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const setup = createDefaultSetup('archipelago');
    setup.slots[0].slotType = 'ai';
    setup.slots[1].slotType = 'ai';
    setup.slots[2].slotType = 'ai';
    setup.slots[3].slotType = 'ai';
    let demoState = createGameState(setup);

    // Add a couple of decorative boats cruising the archipelago channels
    demoState.pieces.push(
      { id: 'demo_boat_1', type: 'boat', owner: 1, x: 9, y: 5, hasMoved: false, cargo: { id: 'dc1', type: 'knight', owner: 1, x: 9, y: 5, hasMoved: false, cargo: null } },
      { id: 'demo_boat_2', type: 'boat', owner: 3, x: 16, y: 13, hasMoved: false, cargo: { id: 'dc2', type: 'queen', owner: 3, x: 16, y: 13, hasMoved: false, cargo: null } }
    );

    const renderer = new BoardRenderer();
    let rafId = 0;
    let lastTime = performance.now();
    let moveAccum = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      const t = now / 1000;

      moveAccum += dt;
      if (moveAccum >= 1.1) {
        moveAccum = 0;
        const active = getActivePlayer(demoState);
        const movable = demoState.pieces.filter((p) => p.owner === active.id && !p.hasMoved);
        let acted = false;
        for (const p of movable) {
          const moves = getLegalMovesForPiece(demoState, p);
          if (moves.length > 0) {
            const pick = moves[Math.floor(Math.random() * moves.length)];
            const res = applyAction(demoState, {
              type: 'MOVE_PIECE',
              playerId: active.id,
              pieceId: p.id,
              toX: pick.x,
              toY: pick.y,
            });
            if (!res.error) {
              demoState = res.state;
              acted = true;
              break;
            }
          }
        }
        if (!acted) {
          const res = applyAction(demoState, { type: 'END_TURN', playerId: active.id });
          if (!res.error) demoState = res.state;
        }
        if (demoState.winnerPlayerIds !== null || demoState.round > 14) {
          demoState = createGameState(setup);
        }
        renderer.ingestEvents(demoState, 1);
      }

      renderer.tick(dt, 1);

      const cam: Camera = {
        x: (demoState.width * TILE_SIZE) / 2 + Math.sin(t * 0.14) * 42,
        y: (demoState.height * TILE_SIZE) / 2 + Math.cos(t * 0.11) * 28,
        zoom: 1.26,
      };

      renderer.render(ctx, demoState, cam, window.innerWidth, window.innerHeight, t, {
        selectedPieceId: null,
        legalMoves: [],
        highlightBuildTiles: [],
        premoveTargets: [],
        arrows: [],
        draftArrow: null,
        visibleTiles: null,
        showCoordinates: false,
        colorblindPatterns: false,
        hoverTile: null,
      });

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-y-auto flex flex-col items-center justify-center p-4">
      <canvas ref={canvasRef} data-testid="menu-bg-canvas" className="fixed inset-0 w-full h-full pointer-events-none" />

      {/* Subtle radial vignette for crisp title contrast */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(circle at center, rgba(20, 40, 60, 0.25) 0%, rgba(10, 25, 42, 0.55) 100%)' }}
      />

      <div className="relative z-10 my-auto flex flex-col items-center w-full max-w-lg gap-3 sm:gap-5 py-1">
        <div className="w-[300px] sm:w-[420px] [@media(max-height:460px)]:w-[250px]">
          <ChessConquerLogo size="lg" />
        </div>

        <div className="w-full max-w-sm [@media(max-height:460px)]:max-w-md flex flex-col gap-2 sm:gap-3">
          <div className="grid grid-cols-1 [@media(max-height:460px)]:grid-cols-2 gap-2 sm:gap-3">
            <button
              type="button"
              data-start="true"
              onClick={() => setScreen('setup')}
              className="cartoon-btn w-full flex items-center justify-center gap-2 rounded-2xl bg-[#FFD43B] px-4 py-2.5 sm:py-3.5 [@media(max-height:460px)]:py-2 font-display text-xl sm:text-2xl [@media(max-height:460px)]:text-lg text-[#141414]"
            >
              <Play className="w-5 h-5 fill-[#141414]" />
              Singleplayer – vs AI
            </button>

            <button
              type="button"
              onClick={() => setScreen('lobby')}
              className="cartoon-btn w-full flex items-center justify-center gap-2 rounded-2xl bg-[#FF922B] px-4 py-2.5 sm:py-3 [@media(max-height:460px)]:py-2 font-display text-lg sm:text-xl [@media(max-height:460px)]:text-base text-[#141414]"
            >
              <Users className="w-5 h-5" />
              Multiplayer – Host / Join
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setScreen('editor')}
              className="cartoon-btn flex items-center justify-center gap-2 rounded-2xl bg-[#FFFBF0] px-4 py-2.5 font-display text-lg text-[#141414]"
            >
              <Hammer className="w-4 h-4" />
              Map Editor
            </button>
            <button
              type="button"
              onClick={() => setScreen('replay')}
              className="cartoon-btn flex items-center justify-center gap-2 rounded-2xl bg-[#FFFBF0] px-4 py-2.5 font-display text-lg text-[#141414]"
            >
              <Film className="w-4 h-4" />
              Replays
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setScreen('tutorial')}
              className="cartoon-btn flex items-center justify-center gap-2 rounded-2xl bg-[#8CE94C] px-4 py-2.5 font-display text-lg text-[#141414]"
            >
              <BookOpen className="w-4 h-4" />
              How to Play
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="cartoon-btn flex items-center justify-center gap-2 rounded-2xl bg-[#FFFBF0] px-4 py-2.5 font-display text-lg text-[#141414]"
            >
              <Settings className="w-4 h-4" />
              Settings
            </button>
          </div>

          <button
            type="button"
            onClick={quickStartSingleplayer}
            className="mx-auto mt-1 inline-flex items-center gap-1.5 rounded-xl border-2 border-[#141414] bg-white/95 px-4 py-1.5 text-xs font-extrabold text-[#141414] hover:bg-[#FFE066] transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            Quick Play (Enter / Space)
          </button>
        </div>
      </div>

      <div className="hidden md:block fixed bottom-3 left-0 right-0 z-10 text-center px-4 pointer-events-none">
        <span className="text-xs font-bold text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]">
          Click Select · Drag Pan · Wheel Zoom · Right-Drag Arrows · Space End Turn
        </span>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </main>
  );
}
