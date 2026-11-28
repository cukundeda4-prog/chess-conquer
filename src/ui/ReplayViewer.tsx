import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Pause, Play, SkipBack, SkipForward, Trash2, Upload } from 'lucide-react';
import { applyAction } from '../engine/rules';
import { createGameState } from '../engine/state';
import type { GameState, ReplayData } from '../engine/types';
import { BoardRenderer } from '../render/boardRenderer';
import { clampCamera, createFittedCamera, type Camera } from '../render/camera';
import { useGameStore } from '../store/useGameStore';

export function ReplayViewer() {
  const replays = useGameStore((s) => s.replays);
  const importReplay = useGameStore((s) => s.importReplay);
  const deleteReplay = useGameStore((s) => s.deleteReplay);
  const setScreen = useGameStore((s) => s.setScreen);
  const showToast = useGameStore((s) => s.showToast);

  const [selectedId, setSelectedId] = useState<string | null>(replays[0]?.id ?? null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const selectedReplay = replays.find((r) => r.id === selectedId) ?? replays[0] ?? null;

  const statesTimeline = useMemo<GameState[]>(() => {
    if (!selectedReplay) return [];
    const list: GameState[] = [];
    let cur = createGameState(selectedReplay.setup, [selectedReplay.map]);
    list.push(cur);
    for (const act of selectedReplay.actions) {
      const res = applyAction(cur, act);
      if (!res.error) {
        cur = res.state;
        list.push(cur);
      }
    }
    return list;
  }, [selectedReplay]);

  const currentState = statesTimeline[Math.min(stepIndex, Math.max(0, statesTimeline.length - 1))] ?? null;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<BoardRenderer>(new BoardRenderer());
  const cameraRef = useRef<Camera>({ x: 400, y: 300, zoom: 1 });
  const touchPanRef = useRef<{ active: boolean; lastX: number; lastY: number }>({ active: false, lastX: 0, lastY: 0 });
  const pinchDistRef = useRef<number | null>(null);
  const curRef = useRef(currentState);
  curRef.current = currentState;

  useEffect(() => {
    if (!currentState) return;
    rendererRef.current.ingestEvents(currentState, speed);
  }, [currentState, speed]);

  useEffect(() => {
    if (!selectedReplay || statesTimeline.length === 0) return;
    const st = statesTimeline[0];
    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 40 ? rect.width : window.innerWidth;
    const h = rect && rect.height > 40 ? rect.height : Math.max(240, window.innerHeight * 0.5);
    cameraRef.current = createFittedCamera(st.width, st.height, w, h, w < 640 ? 16 : 60);
    setStepIndex(0);
    setPlaying(false);
  }, [selectedReplay?.id, statesTimeline.length]);

  useEffect(() => {
    if (!playing || statesTimeline.length === 0) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= statesTimeline.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, Math.round(520 / speed));
    return () => window.clearInterval(timer);
  }, [playing, speed, statesTimeline.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      rendererRef.current.tick(dt, speed);
      if (curRef.current) {
        const rect = canvas.getBoundingClientRect();
        rendererRef.current.render(ctx, curRef.current, cameraRef.current, rect.width, rect.height, now / 1000, {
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
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [speed]);

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ReplayData;
        if (parsed && Array.isArray(parsed.actions) && parsed.map) {
          importReplay(parsed);
          setSelectedId(parsed.id);
        } else showToast('Invalid replay file.');
      } catch {
        showToast('Failed to parse replay JSON.');
      }
    };
    reader.readAsText(file);
  };

  const handleExport = () => {
    if (!selectedReplay) return;
    const blob = new Blob([JSON.stringify(selectedReplay, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess_conquer_replay_${selectedReplay.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#55A9D3] overflow-hidden">
      <header className="cartoon-panel rounded-none border-x-0 border-t-0 px-4 py-2.5 flex items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setScreen('title')} className="cartoon-btn rounded-xl bg-white p-2" aria-label="Back to menu">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl md:text-3xl">Replay Theater</h1>
        </div>
        <div className="flex items-center gap-2">
          <label className="cartoon-btn flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold cursor-pointer">
            <Upload className="w-4 h-4" />
            Import JSON
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
          {selectedReplay && (
            <button type="button" onClick={handleExport} className="cartoon-btn flex items-center gap-1.5 rounded-xl bg-[#FFD43B] px-3 py-1.5 text-xs font-extrabold">
              <Download className="w-4 h-4" />
              Export JSON
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        <aside className="cartoon-panel rounded-none border-x-0 border-t-0 md:border-y-0 md:border-l-0 max-h-36 md:max-h-none w-full md:w-64 p-3 overflow-y-auto space-y-2 shrink-0">
          <div className="font-display text-lg">Saved Replays ({replays.length})</div>
          {replays.length === 0 && (
            <p className="text-xs font-bold text-[#141414]/65">
              Finish a match or import a JSON replay file to watch it here.
            </p>
          )}
          {replays.map((rep) => (
            <div
              key={rep.id}
              className={`rounded-xl border-2 border-[#141414] p-2.5 flex items-center justify-between gap-2 ${
                selectedReplay?.id === rep.id ? 'bg-[#FFE066]' : 'bg-white'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedId(rep.id)}
                className="text-left flex-1 min-w-0"
              >
                <div className="font-extrabold text-xs truncate">{rep.title}</div>
                <div className="text-[11px] text-[#141414]/70">Winner: {rep.winnerLabel}</div>
              </button>
              <button
                type="button"
                onClick={() => deleteReplay(rep.id)}
                aria-label={`Delete ${rep.title}`}
                className="p-1 text-[#E04848]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </aside>

        <div className="flex-1 flex flex-col relative min-h-0">
          <canvas
            ref={canvasRef}
            onTouchStart={(e) => {
              if (e.touches.length >= 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchDistRef.current = Math.hypot(dx, dy);
                return;
              }
              touchPanRef.current = { active: true, lastX: e.touches[0].clientX, lastY: e.touches[0].clientY };
            }}
            onTouchMove={(e) => {
              const st = curRef.current;
              if (!st) return;
              if (e.touches.length === 2 && pinchDistRef.current !== null) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const nextDist = Math.hypot(dx, dy);
                const scale = nextDist / Math.max(1, pinchDistRef.current);
                cameraRef.current = clampCamera(
                  { ...cameraRef.current, zoom: cameraRef.current.zoom * scale },
                  st.width,
                  st.height
                );
                pinchDistRef.current = nextDist;
                return;
              }
              if (touchPanRef.current.active && e.touches.length === 1) {
                const t = e.touches[0];
                const dx = (t.clientX - touchPanRef.current.lastX) / cameraRef.current.zoom;
                const dy = (t.clientY - touchPanRef.current.lastY) / cameraRef.current.zoom;
                cameraRef.current = clampCamera(
                  { ...cameraRef.current, x: cameraRef.current.x - dx, y: cameraRef.current.y - dy },
                  st.width,
                  st.height
                );
                touchPanRef.current.lastX = t.clientX;
                touchPanRef.current.lastY = t.clientY;
              }
            }}
            onTouchEnd={() => {
              pinchDistRef.current = null;
              touchPanRef.current.active = false;
            }}
            className="flex-1 w-full h-full block touch-none"
          />
          {selectedReplay && (
            <div className="cartoon-panel rounded-none border-x-0 border-b-0 px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="cartoon-btn rounded-xl bg-white p-2"
                aria-label="Step Back"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="cartoon-btn rounded-xl bg-[#8CE94C] px-4 py-2 font-display text-base flex items-center gap-1.5"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(statesTimeline.length - 1, i + 1))}
                className="cartoon-btn rounded-xl bg-white p-2"
                aria-label="Step Forward"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <input
                type="range"
                aria-label="Replay scrubber"
                min={0}
                max={Math.max(0, statesTimeline.length - 1)}
                value={stepIndex}
                onChange={(e) => {
                  setPlaying(false);
                  setStepIndex(Number(e.target.value));
                }}
                className="flex-1 min-w-[140px] accent-[#FF922B]"
              />
              <span className="font-mono-num text-xs font-extrabold">
                Step {stepIndex}/{Math.max(0, statesTimeline.length - 1)}
              </span>

              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="rounded-lg border-2 border-[#141414] bg-white px-2 py-1 text-xs font-bold"
              >
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={4}>4×</option>
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
