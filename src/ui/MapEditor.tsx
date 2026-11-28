import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Dices,
  Download,
  Hand,
  Paintbrush,
  Save,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILTIN_MAPS,
  decodeMapCode,
  encodeMapCode,
  generateIslandMap,
  validateMapConnectivity,
} from '../engine/maps';
import { createDefaultSetup, createGameState } from '../engine/state';
import type { MapDefinition, MapTheme } from '../engine/types';
import { BoardRenderer } from '../render/boardRenderer';
import { clampCamera, createFittedCamera, screenToTile, type Camera } from '../render/camera';
import { useGameStore } from '../store/useGameStore';

type BrushTool = 'land' | 'water' | 'void' | 'neutral_rook' | 'neutral_farm' | 'spawn' | 'erase';

export function MapEditor() {
  const setScreen = useGameStore((s) => s.setScreen);
  const saveCustomMap = useGameStore((s) => s.saveCustomMap);
  const customMaps = useGameStore((s) => s.customMaps);
  const showToast = useGameStore((s) => s.showToast);

  const [map, setMap] = useState<MapDefinition>(() => structuredClone(BUILTIN_MAPS[0]));
  const [tool, setTool] = useState<BrushTool>('land');
  const [spawnSlot, setSpawnSlot] = useState(1);
  const [brushSize, setBrushSize] = useState(1);
  const [mirrorX, setMirrorX] = useState(false);
  const [landRatio, setLandRatio] = useState(0.48);
  const [shareInput, setShareInput] = useState('');
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [touchMode, setTouchMode] = useState<'paint' | 'pan'>('paint');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<BoardRenderer>(new BoardRenderer());
  const cameraRef = useRef<Camera>(createFittedCamera(map.width, map.height, 960, 620, 40));
  const paintingRef = useRef(false);
  const pinchDistRef = useRef<number | null>(null);
  const panningRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Build preview GameState for the renderer
  const previewState = useMemo(() => {
    const setup = createDefaultSetup(map.id);
    for (let i = 0; i < setup.slots.length; i++) {
      const hasSpawn = map.spawns.some((s) => s.playerSlot === setup.slots[i].id);
      setup.slots[i].slotType = hasSpawn ? 'human' : 'closed';
    }
    const st = createGameState(setup, [map]);
    // Clear auto-spawned armies so editor accurately shows raw map terrain, spawns, and neutral pieces
    st.pieces = map.neutralPieces.map((np, i) => ({
      id: `ed_np_${i}`,
      type: np.type,
      owner: 0,
      x: np.x,
      y: np.y,
      hasMoved: false,
      cargo: null,
    }));
    for (let y = 0; y < st.height; y++) {
      for (let x = 0; x < st.width; x++) {
        st.tiles[y][x].owner = null;
        st.tiles[y][x].building = null;
      }
    }
    for (const nb of map.neutralBuildings) {
      if (st.tiles[nb.y]?.[nb.x]) {
        st.tiles[nb.y][nb.x].building = { type: nb.type, owner: 0 };
      }
    }
    for (const sp of map.spawns) {
      if (st.tiles[sp.y]?.[sp.x]) {
        st.tiles[sp.y][sp.x].owner = sp.playerSlot;
        st.tiles[sp.y][sp.x].building = { type: 'capital', owner: sp.playerSlot };
      }
    }
    return st;
  }, [map]);

  const previewRef = useRef(previewState);
  previewRef.current = previewState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const fitToCanvas = (w: number, h: number, mw = map.width, mh = map.height) => {
      if (w > 40 && h > 40) {
        cameraRef.current = createFittedCamera(mw, mh, w, h, w < 640 ? 20 : 40);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const initRect = canvas.getBoundingClientRect();
    fitToCanvas(initRect.width, initRect.height);
    window.addEventListener('resize', resize);

    let rafId = 0;
    const loop = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      rendererRef.current.render(ctx, previewRef.current, cameraRef.current, rect.width, rect.height, now / 1000, {
        selectedPieceId: null,
        legalMoves: [],
        highlightBuildTiles: [],
        premoveTargets: [],
        arrows: [],
        draftArrow: null,
        visibleTiles: null,
        showCoordinates: true,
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

  const applyBrushAt = (tx: number, ty: number) => {
    setMap((prev) => {
      const next = structuredClone(prev);
      const radius = brushSize - 1;
      const paintOne = (px: number, py: number) => {
        if (px < 0 || py < 0 || px >= next.width || py >= next.height) return;
        if (tool === 'land' || tool === 'water' || tool === 'void') {
          next.tiles[py][px] = tool;
          if (tool !== 'land') {
            next.neutralPieces = next.neutralPieces.filter((p) => !(p.x === px && p.y === py));
            next.neutralBuildings = next.neutralBuildings.filter((b) => !(b.x === px && b.y === py));
            next.spawns = next.spawns.filter((s) => !(s.x === px && s.y === py));
          }
        } else if (tool === 'neutral_rook') {
          next.tiles[py][px] = 'land';
          if (!next.neutralPieces.some((p) => p.x === px && p.y === py)) {
            next.neutralPieces.push({ type: 'rook', x: px, y: py });
          }
        } else if (tool === 'neutral_farm') {
          next.tiles[py][px] = 'land';
          if (!next.neutralBuildings.some((b) => b.x === px && b.y === py)) {
            next.neutralBuildings.push({ type: 'farm', x: px, y: py });
          }
        } else if (tool === 'erase') {
          next.neutralPieces = next.neutralPieces.filter((p) => !(p.x === px && p.y === py));
          next.neutralBuildings = next.neutralBuildings.filter((b) => !(b.x === px && b.y === py));
          next.spawns = next.spawns.filter((s) => !(s.x === px && s.y === py));
        }
      };

      if (tool === 'spawn') {
        if (tx >= 0 && ty >= 0 && tx < next.width && ty < next.height) {
          next.tiles[ty][tx] = 'land';
          next.spawns = next.spawns.filter((s) => s.playerSlot !== spawnSlot);
          next.spawns.push({ playerSlot: spawnSlot, x: tx, y: ty });
          next.spawns.sort((a, b) => a.playerSlot - b.playerSlot);
        }
        return next;
      }

      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          paintOne(tx + dx, ty + dy);
          if (mirrorX) {
            paintOne(next.width - 1 - (tx + dx), ty + dy);
          }
        }
      }
      return next;
    });
  };

  const validation = useMemo(() => validateMapConnectivity(map), [map]);

  const handleSave = () => {
    const id = map.isBuiltin ? `custom_${Date.now()}` : map.id;
    const saved: MapDefinition = { ...map, id, isBuiltin: false };
    setMap(saved);
    saveCustomMap(saved);
  };

  const handleGenerate = () => {
    const gen = generateIslandMap({
      width: map.width,
      height: map.height,
      landRatio,
      seed: Math.floor(Math.random() * 999999),
      playerCount: 4,
      theme: map.theme,
      symmetric: mirrorX,
      name: `Custom Island ${Math.floor(Math.random() * 900 + 100)}`,
    });
    setMap(gen);
    const rect = canvasRef.current?.getBoundingClientRect();
    cameraRef.current = createFittedCamera(
      gen.width,
      gen.height,
      rect?.width || 960,
      rect?.height || 620,
      (rect?.width || 960) < 640 ? 20 : 40
    );
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${map.name.toLowerCase().replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as MapDefinition;
        if (parsed && Array.isArray(parsed.tiles)) {
          setMap({ ...parsed, isBuiltin: false });
          showToast(`Imported "${parsed.name}"`);
        }
      } catch {
        showToast('Invalid map JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#2C7296] overflow-hidden">
      {/* Top Toolbar */}
      <header className="cartoon-panel rounded-none border-x-0 border-t-0 px-2.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button type="button" onClick={() => setScreen('title')} className="cartoon-btn rounded-xl bg-white p-2" aria-label="Back to menu">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setMobileToolsOpen((o) => !o)}
            className="cartoon-btn md:hidden flex items-center gap-1 rounded-xl bg-[#FFD43B] px-2.5 py-1.5 text-xs font-extrabold"
            aria-label="Toggle Paint Tools"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Tools
          </button>
          <input
            type="text"
            aria-label="Map Name"
            value={map.name}
            onChange={(e) => setMap((p) => ({ ...p, name: e.target.value, isBuiltin: false }))}
            className="rounded-xl border-2 border-[#141414] bg-white px-2.5 py-1 font-display text-base sm:text-xl w-32 sm:w-48"
          />
          <select
            aria-label="Map Theme"
            value={map.theme}
            onChange={(e) => setMap((p) => ({ ...p, theme: e.target.value as MapTheme }))}
            className="rounded-xl border-2 border-[#141414] bg-white px-2 py-1.5 text-xs font-extrabold"
          >
            <option value="ocean">Ocean Theme</option>
            <option value="space">Space Starfield</option>
            <option value="desert">Desert Theme</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={handleGenerate} className="cartoon-btn flex items-center gap-1.5 rounded-xl bg-[#FFD43B] px-2.5 sm:px-3 py-1.5 text-xs font-extrabold">
            <Dices className="w-4 h-4" />
            <span className="hidden sm:inline">Generate Island</span> ({Math.round(landRatio * 100)}%)
          </button>
          <input
            type="range"
            aria-label="Land percentage"
            min={25}
            max={75}
            value={Math.round(landRatio * 100)}
            onChange={(e) => setLandRatio(Number(e.target.value) / 100)}
            className="hidden sm:block w-20 accent-[#FF922B]"
          />
          <button type="button" onClick={handleSave} className="cartoon-btn flex items-center gap-1.5 rounded-xl bg-[#8CE94C] px-2.5 sm:px-3 py-1.5 text-xs font-extrabold">
            <Save className="w-4 h-4" />
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              const code = encodeMapCode(map);
              navigator.clipboard?.writeText(code);
              showToast('Copied compressed map share code!');
            }}
            className="cartoon-btn flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-xs font-extrabold"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Share Code</span>
          </button>
          <button type="button" onClick={handleExportJson} aria-label="Export JSON" className="cartoon-btn rounded-xl bg-white p-2" title="Export JSON">
            <Download className="w-4 h-4" />
          </button>
          <label className="cartoon-btn rounded-xl bg-white p-2 cursor-pointer" title="Import JSON" aria-label="Import JSON">
            <Upload className="w-4 h-4" />
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Brush Panel (Drawer on mobile, Sidebar on md+) */}
        <aside
          className={`cartoon-panel rounded-none border-y-0 border-l-0 w-64 max-w-[85vw] md:w-60 p-3 flex-col gap-3 overflow-y-auto z-30 text-xs font-bold ${
            mobileToolsOpen ? 'flex fixed inset-y-0 left-0 shadow-2xl md:static' : 'hidden md:flex'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="font-display text-base">Paint Tool</div>
            <button
              type="button"
              onClick={() => setMobileToolsOpen(false)}
              className="md:hidden rounded-lg border-2 border-[#141414] bg-white p-1"
              aria-label="Close tools"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['land', 'Land'],
                  ['water', 'Water'],
                  ['void', 'Void'],
                  ['neutral_rook', 'Neutral Rook'],
                  ['neutral_farm', 'Neutral Farm'],
                  ['spawn', 'Player Spawn'],
                  ['erase', 'Erase Piece'],
                ] as [BrushTool, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTool(id)}
                  className={`rounded-lg border-2 border-[#141414] px-2 py-1.5 text-left ${
                    tool === id ? 'bg-[#FFD43B]' : 'bg-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {tool === 'spawn' && (
            <div>
              <div className="mb-1">Player Slot (1–8)</div>
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSpawnSlot(n)}
                    className={`rounded border-2 border-[#141414] py-1 font-display ${
                      spawnSlot === n ? 'bg-[#FF922B]' : 'bg-white'
                    }`}
                  >
                    P{n}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span>Brush Size</span>
            <div className="flex gap-1">
              {[1, 2, 3].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setBrushSize(sz)}
                  className={`rounded border-2 border-[#141414] px-2 py-0.5 ${
                    brushSize === sz ? 'bg-[#FFD43B]' : 'bg-white'
                  }`}
                >
                  {sz}×{sz}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={mirrorX} onChange={(e) => setMirrorX(e.target.checked)} className="w-4 h-4" />
            Symmetry Mirror (Left/Right)
          </label>

          <div>
            <div className="mb-1">Load Template / Saved</div>
            <select
              value={map.id}
              onChange={(e) => {
                const found = [...BUILTIN_MAPS, ...customMaps].find((m) => m.id === e.target.value);
                if (found) {
                  setMap(structuredClone(found));
                  const rect = canvasRef.current?.getBoundingClientRect();
                  cameraRef.current = createFittedCamera(
                    found.width,
                    found.height,
                    rect?.width || 960,
                    rect?.height || 620,
                    (rect?.width || 960) < 640 ? 20 : 40
                  );
                }
              }}
              className="w-full rounded-lg border-2 border-[#141414] bg-white px-2 py-1"
            >
              {[...BUILTIN_MAPS, ...customMaps].map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1">Paste Map Code</div>
            <div className="flex gap-1">
              <input
                type="text"
                value={shareInput}
                onChange={(e) => setShareInput(e.target.value)}
                placeholder="Paste code…"
                className="flex-1 rounded-lg border-2 border-[#141414] bg-white px-2 py-1"
              />
              <button
                type="button"
                onClick={() => {
                  const dec = decodeMapCode(shareInput);
                  if (dec) {
                    setMap(dec);
                    setShareInput('');
                    showToast('Loaded shared map!');
                  } else showToast('Invalid share code.');
                }}
                className="rounded-lg border-2 border-[#141414] bg-[#8CE94C] px-2 py-1"
              >
                Load
              </button>
            </div>
          </div>

          <div
            className={`rounded-xl border-2 border-[#141414] p-2.5 ${
              validation.valid ? 'bg-[#8CE94C]/40' : 'bg-[#FFE066]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-extrabold mb-1">
              {validation.valid ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {validation.valid ? 'Map Validated' : 'Connectivity Check'}
            </div>
            {validation.warnings.map((w, i) => (
              <div key={i} className="text-[11px]">
                • {w}
              </div>
            ))}
          </div>
        </aside>

        {/* Interactive Editor Canvas */}
        <div className="flex-1 relative">
          <canvas
            ref={canvasRef}
            onMouseDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.button === 2 || e.button === 1) {
                panningRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
                return;
              }
              paintingRef.current = true;
              const { tx, ty } = screenToTile(
                cameraRef.current,
                e.clientX - rect.left,
                e.clientY - rect.top,
                rect.width,
                rect.height
              );
              applyBrushAt(tx, ty);
            }}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (panningRef.current.active) {
                const dx = (e.clientX - panningRef.current.lastX) / cameraRef.current.zoom;
                const dy = (e.clientY - panningRef.current.lastY) / cameraRef.current.zoom;
                cameraRef.current = clampCamera(
                  { ...cameraRef.current, x: cameraRef.current.x - dx, y: cameraRef.current.y - dy },
                  map.width,
                  map.height
                );
                panningRef.current.lastX = e.clientX;
                panningRef.current.lastY = e.clientY;
                return;
              }
              if (paintingRef.current && tool !== 'spawn') {
                const { tx, ty } = screenToTile(
                  cameraRef.current,
                  e.clientX - rect.left,
                  e.clientY - rect.top,
                  rect.width,
                  rect.height
                );
                applyBrushAt(tx, ty);
              }
            }}
            onMouseUp={() => {
              paintingRef.current = false;
              panningRef.current.active = false;
            }}
            onWheel={(e) => {
              const factor = e.deltaY < 0 ? 1.12 : 0.89;
              cameraRef.current = clampCamera(
                { ...cameraRef.current, zoom: cameraRef.current.zoom * factor },
                map.width,
                map.height
              );
            }}
            onTouchStart={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.touches.length >= 2) {
                paintingRef.current = false;
                panningRef.current.active = false;
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchDistRef.current = Math.hypot(dx, dy);
                return;
              }
              const t = e.touches[0];
              if (touchMode === 'pan') {
                panningRef.current = { active: true, lastX: t.clientX, lastY: t.clientY };
                return;
              }
              paintingRef.current = true;
              const { tx, ty } = screenToTile(
                cameraRef.current,
                t.clientX - rect.left,
                t.clientY - rect.top,
                rect.width,
                rect.height
              );
              applyBrushAt(tx, ty);
            }}
            onTouchMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.touches.length === 2 && pinchDistRef.current !== null) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const nextDist = Math.hypot(dx, dy);
                const scale = nextDist / Math.max(1, pinchDistRef.current);
                cameraRef.current = clampCamera(
                  { ...cameraRef.current, zoom: cameraRef.current.zoom * scale },
                  map.width,
                  map.height
                );
                pinchDistRef.current = nextDist;
                return;
              }
              const t = e.touches[0];
              if (panningRef.current.active) {
                const dx = (t.clientX - panningRef.current.lastX) / cameraRef.current.zoom;
                const dy = (t.clientY - panningRef.current.lastY) / cameraRef.current.zoom;
                cameraRef.current = clampCamera(
                  { ...cameraRef.current, x: cameraRef.current.x - dx, y: cameraRef.current.y - dy },
                  map.width,
                  map.height
                );
                panningRef.current.lastX = t.clientX;
                panningRef.current.lastY = t.clientY;
                return;
              }
              if (paintingRef.current && tool !== 'spawn') {
                const { tx, ty } = screenToTile(
                  cameraRef.current,
                  t.clientX - rect.left,
                  t.clientY - rect.top,
                  rect.width,
                  rect.height
                );
                applyBrushAt(tx, ty);
              }
            }}
            onTouchEnd={(e) => {
              if (e.touches.length === 0) {
                pinchDistRef.current = null;
                paintingRef.current = false;
                panningRef.current.active = false;
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full block cursor-crosshair touch-none"
          />

          {/* Mobile Paint / Pan Touch Mode Switcher */}
          <div className="md:hidden absolute bottom-3 left-3 flex gap-1.5 z-10">
            <button
              type="button"
              onClick={() => setTouchMode('paint')}
              className={`cartoon-btn flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                touchMode === 'paint' ? 'bg-[#FFD43B]' : 'bg-white'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" />
              Paint
            </button>
            <button
              type="button"
              onClick={() => setTouchMode('pan')}
              className={`cartoon-btn flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                touchMode === 'pan' ? 'bg-[#FFD43B]' : 'bg-white'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              Pan
            </button>
          </div>

          <div className="hidden sm:block absolute bottom-3 right-3 rounded-lg border-2 border-[#141414] bg-[#FFFBF0] px-3 py-1 text-xs font-bold pointer-events-none">
            Left-click: Paint · Right-drag: Pan · Wheel: Zoom
          </div>
        </div>
      </div>
    </div>
  );
}
