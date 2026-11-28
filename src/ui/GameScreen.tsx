import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  BookOpen,
  Coins,
  Flag,
  Handshake,
  HelpCircle,
  History,
  LocateFixed,
  Map as MapIcon,
  Pause,
  RotateCcw,
  Save,
  Settings,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { chooseBestAiAction } from '../ai/eval';
import type { AiWorkerRequest, AiWorkerResponse } from '../ai/worker';
import { getColorOption, PLAYER_COLORS, UNIT_DEFINITIONS, UNIT_ORDER } from '../engine/config';
import { getLegalMovesForPiece, getPieceAt } from '../engine/pieces';
import {
  applyAction,
  getActivePlayer,
  getBuildingCost,
  getBuildTiles,
  getSpawnTilesForUnit,
  getUnitCost,
} from '../engine/rules';
import { computePlayerIncome, computeVisibleTiles } from '../engine/state';
import type { BuildingType, GameAction, GameState, LegalMove, PieceType } from '../engine/types';
import { countFarms, countLandTiles, hasCapital } from '../engine/win';
import type { ChatMessage, PlanningArrow } from '../net/protocol';
import { BoardRenderer } from '../render/boardRenderer';
import { clampCamera, createFittedCamera, screenToTile, TILE_SIZE, type Camera } from '../render/camera';
import { useGameStore } from '../store/useGameStore';
import { DiplomacyModal } from './DiplomacyModal';
import { GameOverModal } from './GameOverModal';
import { PieceSvgIcon } from './PieceSvgIcon';
import { SettingsModal } from './SettingsModal';

interface GameScreenProps {
  onSendMultiplayerAction?: (action: GameAction) => void;
  onSendMultiplayerArrows?: (playerId: number, arrows: PlanningArrow[]) => void;
  multiplayerChat?: ChatMessage[];
  onSendChat?: (text: string, isEmote?: boolean) => void;
  pingMs?: number | null;
}

export function GameScreen({
  onSendMultiplayerAction,
  onSendMultiplayerArrows,
  multiplayerChat = [],
  onSendChat,
  pingMs = null,
}: GameScreenProps) {
  const gameState = useGameStore((s) => s.gameState);
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const isMultiplayer = useGameStore((s) => s.isMultiplayer);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const selectedPieceId = useGameStore((s) => s.selectedPieceId);
  const setSelectedPieceId = useGameStore((s) => s.setSelectedPieceId);
  const buildSelection = useGameStore((s) => s.buildSelection);
  const setBuildSelection = useGameStore((s) => s.setBuildSelection);
  const premoves = useGameStore((s) => s.premoves);
  const addPremove = useGameStore((s) => s.addPremove);
  const clearPremoves = useGameStore((s) => s.clearPremoves);
  const arrows = useGameStore((s) => s.arrows);
  const setArrows = useGameStore((s) => s.setArrows);
  const alliedArrows = useGameStore((s) => s.alliedArrows);
  const undoStack = useGameStore((s) => s.undoStack);
  const undoLastAction = useGameStore((s) => s.undoLastAction);
  const dispatchLocalAction = useGameStore((s) => s.dispatchLocalAction);
  const saveCurrentSingleplayer = useGameStore((s) => s.saveCurrentSingleplayer);
  const paused = useGameStore((s) => s.paused);
  const setPaused = useGameStore((s) => s.setPaused);
  const showSettings = useGameStore((s) => s.showSettings);
  const setShowSettings = useGameStore((s) => s.setShowSettings);
  const showHelp = useGameStore((s) => s.showHelp);
  const setShowHelp = useGameStore((s) => s.setShowHelp);
  const showDiplomacy = useGameStore((s) => s.showDiplomacy);
  const setShowDiplomacy = useGameStore((s) => s.setShowDiplomacy);
  const showHistory = useGameStore((s) => s.showHistory);
  const setShowHistory = useGameStore((s) => s.setShowHistory);
  const showMinimap = useGameStore((s) => s.showMinimap);
  const setShowMinimap = useGameStore((s) => s.setShowMinimap);
  const toast = useGameStore((s) => s.toast);
  const startSingleplayerMatch = useGameStore((s) => s.startSingleplayerMatch);
  const exitToMenu = useGameStore((s) => s.exitToMenu);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<BoardRenderer>(new BoardRenderer());
  const cameraRef = useRef<Camera>({ x: 400, y: 300, zoom: 1 });
  const cameraInitializedForId = useRef<string | null>(null);
  const lastFitSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const stateRef = useRef<GameState | null>(gameState);
  stateRef.current = gameState;

  const fitCameraToViewport = useCallback((st: GameState) => {
    const w = canvasRef.current?.clientWidth || window.innerWidth;
    const h = canvasRef.current?.clientHeight || window.innerHeight;
    const padX = w < 640 ? 16 : h < 500 ? 64 : 110;
    const padY = w < 640 ? 122 : h < 500 ? 84 : 110;
    cameraRef.current = createFittedCamera(st.width, st.height, w, h, padX, padY);
    lastFitSizeRef.current = { w, h };
  }, []);

  const hoverTileRef = useRef<{ x: number; y: number } | null>(null);
  const draftArrowRef = useRef<{ fromX: number; fromY: number; toX: number; toY: number } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    button: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    longPressArrow: boolean;
  }>({
    active: false,
    button: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    longPressArrow: false,
  });
  const pinchDistRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [showBuildBar, setShowBuildBar] = useState(true);
  const [chatText, setChatText] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number>(0);

  const activePlayer = gameState ? getActivePlayer(gameState) : null;
  const canControlActive = Boolean(
    gameState &&
      activePlayer &&
      activePlayer.alive &&
      gameState.winnerPlayerIds === null &&
      activePlayer.slotType === 'human' &&
      (!isMultiplayer || localPlayerId === activePlayer.id)
  );

  const viewerPlayerId = useMemo(() => {
    if (!gameState) return 1;
    if (isMultiplayer && localPlayerId) return localPlayerId;
    if (activePlayer && activePlayer.slotType === 'human') return activePlayer.id;
    const firstHuman = gameState.players.find((p) => p.slotType === 'human' && p.alive);
    return firstHuman?.id ?? activePlayer?.id ?? 1;
  }, [gameState, isMultiplayer, localPlayerId, activePlayer]);

  const dispatchAction = useCallback(
    (action: GameAction) => {
      if (isMultiplayer && onSendMultiplayerAction) {
        onSendMultiplayerAction(action);
      } else {
        dispatchLocalAction(action);
      }
    },
    [isMultiplayer, onSendMultiplayerAction, dispatchLocalAction]
  );

  // Sync game state events to renderer
  useEffect(() => {
    if (!gameState) return;
    const speedMult =
      settings.animationSpeed === 'fast' ? 1.8 : settings.animationSpeed === 'slow' ? 0.65 : 1;
    rendererRef.current.ingestEvents(gameState, speedMult);

    if (cameraInitializedForId.current !== gameState.id) {
      cameraInitializedForId.current = gameState.id;
      fitCameraToViewport(gameState);
    }
  }, [fitCameraToViewport, gameState, settings.animationSpeed]);

  // Execute premoves at the start of a human turn
  useEffect(() => {
    if (!gameState || !canControlActive || premoves.length === 0) return;
    const timer = window.setTimeout(() => {
      let cur = gameState;
      for (const pm of premoves) {
        const piece = cur.pieces.find((p) => p.id === pm.pieceId && p.owner === activePlayer?.id && !p.hasMoved);
        if (!piece) continue;
        const legal = getLegalMovesForPiece(cur, piece);
        if (legal.some((m) => m.x === pm.toX && m.y === pm.toY)) {
          const action: GameAction = {
            type: 'MOVE_PIECE',
            playerId: piece.owner,
            pieceId: piece.id,
            toX: pm.toX,
            toY: pm.toY,
          };
          dispatchAction(action);
          const next = applyAction(cur, action);
          if (!next.error) cur = next.state;
        }
      }
      clearPremoves();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activePlayer?.id, canControlActive, clearPremoves, dispatchAction, gameState, premoves]);

  // Turn timer countdown
  useEffect(() => {
    if (!gameState || gameState.config.turnTimerSec <= 0 || gameState.winnerPlayerIds !== null) {
      setTurnSecondsLeft(0);
      return;
    }
    setTurnSecondsLeft(gameState.config.turnTimerSec);
  }, [gameState?.turnStep, gameState?.config.turnTimerSec, gameState?.winnerPlayerIds]);

  useEffect(() => {
    if (!gameState || gameState.config.turnTimerSec <= 0 || paused || gameState.winnerPlayerIds !== null) {
      return;
    }
    const id = window.setInterval(() => {
      setTurnSecondsLeft((prev) => {
        if (prev <= 1) {
          if (canControlActive && activePlayer) {
            dispatchAction({ type: 'END_TURN', playerId: activePlayer.id });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activePlayer, canControlActive, dispatchAction, gameState, paused]);

  // Web Worker AI Turn Runner (host runs AI in multiplayer, or local client in singleplayer)
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => {
    try {
      workerRef.current = new Worker(new URL('../ai/worker.ts', import.meta.url), { type: 'module' });
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!gameState || paused || gameState.winnerPlayerIds !== null) return;
    if (!activePlayer || !activePlayer.alive || activePlayer.slotType !== 'ai') return;
    if (isMultiplayer && localPlayerId !== 1) return; // Host (slot 1) runs AI in multiplayer

    const delayMs =
      settings.animationSpeed === 'fast' ? 180 : settings.animationSpeed === 'slow' ? 680 : 380;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const w = workerRef.current;
      if (w) {
        const reqId = Date.now() + Math.random();
        const onMsg = (ev: MessageEvent<AiWorkerResponse>) => {
          if (ev.data.requestId !== reqId) return;
          w.removeEventListener('message', onMsg);
          if (!cancelled) dispatchAction(ev.data.action);
        };
        w.addEventListener('message', onMsg);
        const req: AiWorkerRequest = {
          requestId: reqId,
          state: gameState,
          playerId: activePlayer.id,
          difficulty: activePlayer.aiDifficulty,
        };
        w.postMessage(req);
      } else {
        const act = chooseBestAiAction(gameState, activePlayer.id, activePlayer.aiDifficulty);
        dispatchAction(act);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activePlayer,
    dispatchAction,
    gameState,
    isMultiplayer,
    localPlayerId,
    paused,
    settings.animationSpeed,
  ]);

  // Derived legal moves & build highlights
  const selectedPiece = useMemo(
    () => (gameState && selectedPieceId ? gameState.pieces.find((p) => p.id === selectedPieceId) ?? null : null),
    [gameState, selectedPieceId]
  );

  const legalMoves: LegalMove[] = useMemo(() => {
    if (!gameState || !selectedPiece || !activePlayer) return [];
    if (selectedPiece.owner === activePlayer.id && canControlActive) {
      return getLegalMovesForPiece(gameState, selectedPiece);
    }
    // Premove preview when it's not our turn
    if (selectedPiece.owner === viewerPlayerId && !canControlActive) {
      const clone = { ...selectedPiece, hasMoved: false };
      return getLegalMovesForPiece(gameState, clone);
    }
    return [];
  }, [activePlayer, canControlActive, gameState, selectedPiece, viewerPlayerId]);

  const highlightBuildTiles = useMemo(() => {
    if (!gameState || !buildSelection || !activePlayer || !canControlActive) return [];
    if (buildSelection.kind === 'unit') {
      return getSpawnTilesForUnit(gameState, activePlayer.id, buildSelection.unitType);
    }
    if (buildSelection.kind === 'building') {
      return getBuildTiles(gameState, activePlayer.id, buildSelection.buildingType, buildSelection.builderId);
    }
    if (buildSelection.kind === 'rebuild_capital') {
      return getBuildTiles(gameState, activePlayer.id, 'capital');
    }
    return [];
  }, [activePlayer, buildSelection, canControlActive, gameState]);

  const visibleTiles = useMemo(() => {
    if (!gameState || !gameState.config.fogOfWar) return null;
    return computeVisibleTiles(gameState, viewerPlayerId);
  }, [gameState, viewerPlayerId]);

  // Combined arrows (local + allied)
  const allDisplayArrows = useMemo(() => {
    const merged = [...arrows];
    for (const list of Object.values(alliedArrows)) {
      merged.push(...list);
    }
    return merged;
  }, [alliedArrows, arrows]);

  const extrasRef = useRef({
    selectedPieceId,
    legalMoves,
    highlightBuildTiles,
    premoves,
    allDisplayArrows,
    visibleTiles,
    showCoordinates: settings.showCoordinates,
    colorblindPatterns: settings.colorblindPatterns,
  });
  extrasRef.current = {
    selectedPieceId,
    legalMoves,
    highlightBuildTiles,
    premoves,
    allDisplayArrows,
    visibleTiles,
    showCoordinates: settings.showCoordinates,
    colorblindPatterns: settings.colorblindPatterns,
  };

  // Main Canvas animation loop (isolated from React renders)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (
        stateRef.current &&
        (Math.abs(lastFitSizeRef.current.w - w) > 80 || Math.abs(lastFitSizeRef.current.h - h) > 120)
      ) {
        fitCameraToViewport(stateRef.current);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let last = performance.now();
    const speedMult =
      settings.animationSpeed === 'fast' ? 1.8 : settings.animationSpeed === 'slow' ? 0.65 : 1;

    const frame = (now: number) => {
      const rawDt = (now - last) / 1000;
      last = now;
      const dt = Math.min(rawDt, 0.05);
      const curState = stateRef.current;

      if (curState) {
        rendererRef.current.tick(dt, speedMult);
        const ex = extrasRef.current;
        const vw = canvas.clientWidth || window.innerWidth;
        const vh = canvas.clientHeight || window.innerHeight;
        rendererRef.current.render(
          ctx,
          curState,
          cameraRef.current,
          vw,
          vh,
          now / 1000,
          {
            selectedPieceId: ex.selectedPieceId,
            legalMoves: ex.legalMoves,
            highlightBuildTiles: ex.highlightBuildTiles,
            premoveTargets: ex.premoves,
            arrows: ex.allDisplayArrows,
            draftArrow: draftArrowRef.current,
            visibleTiles: ex.visibleTiles,
            showCoordinates: ex.showCoordinates,
            colorblindPatterns: ex.colorblindPatterns,
            hoverTile: hoverTileRef.current,
          }
        );
      }

      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [fitCameraToViewport, settings.animationSpeed]);

  // Minimap render on state change
  useEffect(() => {
    if (!showMinimap || !gameState || !minimapRef.current) return;
    const mc = minimapRef.current;
    const mctx = mc.getContext('2d');
    if (!mctx) return;
    const w = mc.width;
    const h = mc.height;
    const tw = w / gameState.width;
    const th = h / gameState.height;

    mctx.fillStyle = '#2C7296';
    mctx.fillRect(0, 0, w, h);

    for (let y = 0; y < gameState.height; y++) {
      for (let x = 0; x < gameState.width; x++) {
        const tile = gameState.tiles[y][x];
        if (tile.terrain === 'void') continue;
        if (visibleTiles && !visibleTiles[y][x]) {
          mctx.fillStyle = '#1E293B';
        } else if (tile.terrain === 'water') {
          mctx.fillStyle = '#59ADD4';
        } else if (tile.owner === null) {
          mctx.fillStyle = '#828890';
        } else {
          const p = gameState.players.find((pl) => pl.id === tile.owner);
          mctx.fillStyle = getColorOption(p?.colorId ?? 'yellow').ui;
        }
        mctx.fillRect(x * tw, y * th, Math.ceil(tw), Math.ceil(th));
      }
    }
  }, [gameState, showMinimap, visibleTiles]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'Escape') {
        if (showDiplomacy) setShowDiplomacy(false);
        else if (showSettings) setShowSettings(false);
        else if (showHelp) setShowHelp(false);
        else if (selectedPieceId || buildSelection) {
          setSelectedPieceId(null);
          setBuildSelection(null);
        } else {
          setPaused(!paused);
        }
      } else if (e.key === ' ') {
        e.preventDefault();
        if (canControlActive && activePlayer && !paused) {
          dispatchAction({ type: 'END_TURN', playerId: activePlayer.id });
        }
      } else if (e.key.toLowerCase() === 'b') {
        setShowBuildBar((v) => !v);
      } else if (e.key.toLowerCase() === 'd') {
        setShowDiplomacy(!showDiplomacy);
      } else if (e.key.toLowerCase() === 'm') {
        updateSettings({ muted: !settings.muted });
      } else if (e.key === '?' || e.key.toLowerCase() === 'h') {
        setShowHelp(!showHelp);
      } else if ((e.key.toLowerCase() === 'z' || (e.ctrlKey && e.key.toLowerCase() === 'z')) && !isMultiplayer) {
        undoLastAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePlayer,
    buildSelection,
    canControlActive,
    dispatchAction,
    isMultiplayer,
    paused,
    selectedPieceId,
    setBuildSelection,
    setPaused,
    setSelectedPieceId,
    setShowDiplomacy,
    setShowHelp,
    setShowSettings,
    settings.muted,
    showDiplomacy,
    showHelp,
    showSettings,
    undoLastAction,
    updateSettings,
  ]);

  const handleTileTap = useCallback(
    (tx: number, ty: number) => {
      if (!gameState || tx < 0 || ty < 0 || tx >= gameState.width || ty >= gameState.height) return;

      // 1. If in build/spawn placement mode
      if (buildSelection && canControlActive && activePlayer) {
        if (highlightBuildTiles.some((t) => t.x === tx && t.y === ty)) {
          if (buildSelection.kind === 'unit') {
            dispatchAction({
              type: 'SPAWN_UNIT',
              playerId: activePlayer.id,
              unitType: buildSelection.unitType,
              x: tx,
              y: ty,
            });
            setBuildSelection(null);
            return;
          }
          if (buildSelection.kind === 'building') {
            dispatchAction({
              type: 'BUILD_STRUCTURE',
              playerId: activePlayer.id,
              buildingType: buildSelection.buildingType,
              x: tx,
              y: ty,
              builderId: buildSelection.builderId,
            });
            // Keep portal mode open if placing Portal A so user can immediately click Portal B!
            if (buildSelection.buildingType === 'portal' && !activePlayer.pendingPortalA) {
              return;
            }
            setBuildSelection(null);
            return;
          }
          if (buildSelection.kind === 'rebuild_capital') {
            dispatchAction({ type: 'REBUILD_CAPITAL', playerId: activePlayer.id, x: tx, y: ty });
            setBuildSelection(null);
            return;
          }
        }
        setBuildSelection(null);
      }

      // 2. If a piece is currently selected and clicked a legal move
      if (selectedPiece) {
        const move = legalMoves.find((m) => m.x === tx && m.y === ty);
        if (move) {
          if (canControlActive && activePlayer && selectedPiece.owner === activePlayer.id) {
            dispatchAction({
              type: 'MOVE_PIECE',
              playerId: activePlayer.id,
              pieceId: selectedPiece.id,
              toX: tx,
              toY: ty,
            });
            setSelectedPieceId(null);
            return;
          }
          if (!canControlActive && selectedPiece.owner === viewerPlayerId) {
            addPremove({
              pieceId: selectedPiece.id,
              fromX: selectedPiece.x,
              fromY: selectedPiece.y,
              toX: tx,
              toY: ty,
            });
            setSelectedPieceId(null);
            return;
          }
        }
      }

      // 3. Otherwise select own piece on tile
      const clickedPiece = getPieceAt(gameState, tx, ty);
      if (clickedPiece) {
        const targetOwner = canControlActive ? activePlayer?.id : viewerPlayerId;
        if (clickedPiece.owner === targetOwner && (!canControlActive || !clickedPiece.hasMoved)) {
          setSelectedPieceId(clickedPiece.id);
          return;
        }
      }

      setSelectedPieceId(null);
    },
    [
      activePlayer,
      addPremove,
      buildSelection,
      canControlActive,
      dispatchAction,
      gameState,
      highlightBuildTiles,
      legalMoves,
      selectedPiece,
      setBuildSelection,
      setSelectedPieceId,
      viewerPlayerId,
    ]
  );

  const getCanvasViewport = () => ({
    w: canvasRef.current?.clientWidth || window.innerWidth,
    h: canvasRef.current?.clientHeight || window.innerHeight,
  });

  // Canvas pointer & touch handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    if (e.button === 2) {
      // Right-click drag arrow
      const { tx, ty } = screenToTile(cameraRef.current, e.clientX, e.clientY, w, h);
      draftArrowRef.current = { fromX: tx, fromY: ty, toX: tx, toY: ty };
      dragRef.current = {
        active: true,
        button: 2,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        longPressArrow: false,
      };
      return;
    }
    dragRef.current = {
      active: true,
      button: e.button,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      longPressArrow: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    const { tx, ty } = screenToTile(cameraRef.current, e.clientX, e.clientY, w, h);
    hoverTileRef.current = { x: tx, y: ty };

    const d = dragRef.current;
    if (!d.active) return;

    if (d.button === 2 && draftArrowRef.current) {
      draftArrowRef.current.toX = tx;
      draftArrowRef.current.toY = ty;
      return;
    }

    const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (dist > 6) d.moved = true;
    if (d.moved && (d.button === 0 || d.button === 1)) {
      const dx = (e.clientX - d.lastX) / cameraRef.current.zoom;
      const dy = (e.clientY - d.lastY) / cameraRef.current.zoom;
      cameraRef.current = clampCamera(
        { ...cameraRef.current, x: cameraRef.current.x - dx, y: cameraRef.current.y - dy },
        gameState.width,
        gameState.height
      );
    }
    d.lastX = e.clientX;
    d.lastY = e.clientY;
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    const d = dragRef.current;
    d.active = false;

    if (d.button === 2 && draftArrowRef.current) {
      const arr = draftArrowRef.current;
      draftArrowRef.current = null;
      if (arr.fromX !== arr.toX || arr.fromY !== arr.toY) {
        const col = getColorOption(gameState.players.find((p) => p.id === viewerPlayerId)?.colorId ?? 'orange').ui;
        const nextArrows = [
          ...arrows,
          { id: `arr_${Date.now()}`, playerId: viewerPlayerId, ...arr, color: col },
        ];
        setArrows(nextArrows);
        if (isMultiplayer && onSendMultiplayerArrows) {
          onSendMultiplayerArrows(viewerPlayerId, nextArrows);
        }
      } else {
        setArrows([]);
        if (isMultiplayer && onSendMultiplayerArrows) {
          onSendMultiplayerArrows(viewerPlayerId, []);
        }
      }
      return;
    }

    if (!d.moved && d.button === 0) {
      const { tx, ty } = screenToTile(cameraRef.current, e.clientX, e.clientY, w, h);
      handleTileTap(tx, ty);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cameraRef.current = clampCamera(
      { ...cameraRef.current, zoom: cameraRef.current.zoom * factor },
      gameState.width,
      gameState.height
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    if (e.touches.length >= 2) {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
      dragRef.current.moved = true;
      dragRef.current.longPressArrow = false;
      draftArrowRef.current = null;
      return;
    }
    const t = e.touches[0];
    const { tx, ty } = screenToTile(cameraRef.current, t.clientX, t.clientY, w, h);
    dragRef.current = {
      active: true,
      button: 0,
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      moved: false,
      longPressArrow: false,
    };
    longPressTimerRef.current = window.setTimeout(() => {
      if (!dragRef.current.moved && dragRef.current.active) {
        dragRef.current.longPressArrow = true;
        draftArrowRef.current = { fromX: tx, fromY: ty, toX: tx, toY: ty };
      }
    }, 450);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    if (e.touches.length === 2 && pinchDistRef.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const nextDist = Math.hypot(dx, dy);
      const scale = nextDist / Math.max(1, pinchDistRef.current);
      cameraRef.current = clampCamera(
        { ...cameraRef.current, zoom: cameraRef.current.zoom * scale },
        gameState.width,
        gameState.height
      );
      pinchDistRef.current = nextDist;
      return;
    }
    const t = e.touches[0];
    const d = dragRef.current;
    if (!d.active) return;

    if (pinchDistRef.current !== null) {
      pinchDistRef.current = null;
      d.lastX = t.clientX;
      d.lastY = t.clientY;
      return;
    }

    if (d.longPressArrow && draftArrowRef.current) {
      const { tx, ty } = screenToTile(cameraRef.current, t.clientX, t.clientY, w, h);
      draftArrowRef.current.toX = tx;
      draftArrowRef.current.toY = ty;
      return;
    }

    const dist = Math.hypot(t.clientX - d.startX, t.clientY - d.startY);
    if (dist > 8) {
      d.moved = true;
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    }
    if (d.moved) {
      const dx = (t.clientX - d.lastX) / cameraRef.current.zoom;
      const dy = (t.clientY - d.lastY) / cameraRef.current.zoom;
      cameraRef.current = clampCamera(
        { ...cameraRef.current, x: cameraRef.current.x - dx, y: cameraRef.current.y - dy },
        gameState.width,
        gameState.height
      );
    }
    d.lastX = t.clientX;
    d.lastY = t.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    if (e.touches.length === 1) {
      pinchDistRef.current = null;
      dragRef.current.lastX = e.touches[0].clientX;
      dragRef.current.lastY = e.touches[0].clientY;
      return;
    }
    pinchDistRef.current = null;
    if (!gameState) return;
    const { w, h } = getCanvasViewport();
    const d = dragRef.current;
    d.active = false;

    if (d.longPressArrow && draftArrowRef.current) {
      const arr = draftArrowRef.current;
      draftArrowRef.current = null;
      if (arr.fromX !== arr.toX || arr.fromY !== arr.toY) {
        const col = getColorOption(gameState.players.find((p) => p.id === viewerPlayerId)?.colorId ?? 'orange').ui;
        setArrows([...arrows, { id: `arr_${Date.now()}`, playerId: viewerPlayerId, ...arr, color: col }]);
      }
      return;
    }

    if (!d.moved && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      const { tx, ty } = screenToTile(cameraRef.current, t.clientX, t.clientY, w, h);
      handleTileTap(tx, ty);
    }
  };

  if (!gameState || !activePlayer) return null;

  const activeColor = getColorOption(activePlayer.colorId);
  const { byPlayer } = countLandTiles(gameState);
  const incomingOffersCount = gameState.pendingOffers.filter((o) => o.toPlayerId === viewerPlayerId).length;
  const enabledUnits = UNIT_ORDER.filter((u) => gameState.config.rules.enabledUnits[u]);
  const builderSelected = selectedPiece?.type === 'builder' && canControlActive && !selectedPiece.hasMoved;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated Canvas Layer */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="block w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />

      {/* Pointer-Pass-Through HUD Overlay */}
      <div className="fixed inset-0 pointer-events-none flex flex-col justify-between p-2.5 sm:p-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))]">
        {/* Top Row: Left Player Stack + Right Turn/Utility Controls */}
        <div className="flex items-start justify-between gap-2">
          {/* Left Player Roster (matching trailer frame 00:29) */}
          <div className="pointer-events-auto flex flex-col gap-1 sm:gap-1.5 max-w-[164px] sm:max-w-[230px]">
            <div className="flex flex-col gap-1 sm:gap-1.5 max-h-[144px] sm:max-h-none [@media(max-height:500px)]:max-h-[104px] overflow-y-auto pr-0.5">
              {gameState.players.map((p) => {
                const col = getColorOption(p.colorId);
                const inc = computePlayerIncome(gameState, p.id);
                const isTurn = p.id === activePlayer.id && p.alive;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setShowDiplomacy(true)}
                    className={`flex items-center justify-between gap-1.5 sm:gap-2 rounded-xl border-2 sm:border-3 border-[#141414] px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-extrabold transition-transform ${
                      !p.alive ? 'opacity-45 grayscale' : isTurn ? 'scale-[1.03] shadow-[0_3px_0_#141414]' : 'opacity-90'
                    }`}
                    style={{ backgroundColor: col.ui }}
                  >
                    <span className="truncate max-w-[74px] sm:max-w-[92px] text-[#141414]">
                      {isTurn ? '▶ ' : ''}
                      {p.name}
                    </span>
                    <span className="font-mono-num text-[#141414] whitespace-nowrap">
                      ${p.gold} <span className="opacity-75">+{inc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="rounded-lg border-2 border-[#141414] bg-[#FFFBF0] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-extrabold tabular-nums">
              R{gameState.round} · {byPlayer[viewerPlayerId] ?? 0} tiles
              {isMultiplayer && pingMs !== null ? ` · ${pingMs}ms` : ''}
            </div>
          </div>

          {/* Top-Right Utility Cluster */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {!isMultiplayer && (
                <>
                  <button
                    type="button"
                    disabled={undoStack.length === 0}
                    onClick={undoLastAction}
                    title="Undo (Z)"
                    aria-label="Undo"
                    className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={saveCurrentSingleplayer}
                    title="Save Game"
                    aria-label="Save Game"
                    className="cartoon-btn hidden sm:inline-flex rounded-xl bg-[#FFFBF0] p-2.5"
                  >
                    <Save className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowDiplomacy(true)}
                title="Diplomacy (D)"
                aria-label="Diplomacy"
                className="cartoon-btn relative rounded-xl bg-[#FFFBF0] p-2 sm:p-2.5"
              >
                <Handshake className="w-4 h-4" />
                {incomingOffersCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 rounded-full border-2 border-[#141414] bg-[#FF595E] px-1.5 text-[10px] font-black text-white">
                    {incomingOffersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowHistory(!showHistory)}
                title="Turn History"
                aria-label="Turn History"
                className="cartoon-btn hidden sm:inline-flex rounded-xl bg-[#FFFBF0] p-2.5"
              >
                <History className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowMinimap(!showMinimap)}
                title="Toggle Minimap"
                aria-label="Toggle Minimap"
                className="cartoon-btn hidden sm:inline-flex rounded-xl bg-[#FFFBF0] p-2.5"
              >
                <MapIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowHelp(true)}
                title="Shortcuts (?)"
                aria-label="Keyboard Shortcuts"
                className="cartoon-btn hidden sm:inline-flex rounded-xl bg-[#FFFBF0] p-2.5"
              >
                <HelpCircle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ muted: !settings.muted })}
                title="Mute (M)"
                aria-label="Mute Toggle"
                className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2 sm:p-2.5"
              >
                {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setPaused(true)}
                title="Pause (Esc)"
                aria-label="Pause Menu"
                className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2 sm:p-2.5"
              >
                <Pause className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={!canControlActive}
                onClick={() => activePlayer && dispatchAction({ type: 'END_TURN', playerId: activePlayer.id })}
                className="cartoon-btn rounded-xl bg-[#FFFBF0] px-3 sm:px-4 py-1.5 sm:py-2 font-display text-sm sm:text-lg whitespace-nowrap"
              >
                {canControlActive ? 'END TURN' : activePlayer.slotType === 'ai' ? 'AI THINKING…' : 'WAIT TURN'}
              </button>
            </div>

            {/* Turn Timer Bar */}
            {gameState.config.turnTimerSec > 0 && (
              <div className="w-44 rounded-lg border-2 border-[#141414] bg-white p-0.5">
                <div
                  className="h-2 rounded transition-all"
                  style={{
                    width: `${Math.max(0, (turnSecondsLeft / gameState.config.turnTimerSec) * 100)}%`,
                    backgroundColor: turnSecondsLeft <= 8 ? '#FF595E' : '#8CE94C',
                  }}
                />
              </div>
            )}

            {/* Minimap */}
            {showMinimap && (
              <div className="cartoon-panel rounded-xl p-1 hidden [@media(min-width:640px)_and_(min-height:520px)]:block">
                <canvas
                  ref={minimapRef}
                  width={132}
                  height={92}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rx = (e.clientX - rect.left) / rect.width;
                    const ry = (e.clientY - rect.top) / rect.height;
                    cameraRef.current = {
                      ...cameraRef.current,
                      x: rx * gameState.width * TILE_SIZE,
                      y: ry * gameState.height * TILE_SIZE,
                    };
                  }}
                  className="rounded-lg cursor-pointer block"
                />
              </div>
            )}
          </div>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div className="self-center rounded-xl border-3 border-[#141414] bg-[#FFD43B] px-4 py-1.5 font-extrabold text-sm shadow-[0_3px_0_#141414]">
            {toast}
          </div>
        )}

        {/* Bottom Dock: Contextual Actions + Unit/Building Bar */}
        <div className="flex flex-col items-center gap-2">
          {/* Context bar when piece/premove/rebuild capital active */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
            {selectedPiece?.type === 'nuke' && !selectedPiece.nukeArmed && canControlActive && (
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'ARM_NUKE', playerId: activePlayer.id, pieceId: selectedPiece.id })}
                className="cartoon-btn flex items-center gap-2 rounded-xl bg-[#FF595E] text-white px-4 py-2 font-display text-base"
              >
                <Bomb className="w-4 h-4" />
                Arm Nuke (Detonates in 1 Round)
              </button>
            )}

            {builderSelected && (
              <div className="cartoon-panel flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold">
                <span>Builder 50% Off:</span>
                {(['farm', 'dock', 'bridge'] as BuildingType[]).map((bt) => {
                  const cost = getBuildingCost(gameState, bt, true);
                  return (
                    <button
                      key={bt}
                      type="button"
                      disabled={activePlayer.gold < cost}
                      onClick={() =>
                        setBuildSelection({ kind: 'building', buildingType: bt, builderId: selectedPiece!.id })
                      }
                      className="cartoon-btn rounded-lg bg-[#8CE94C] px-2.5 py-1 capitalize"
                    >
                      {bt} ${cost}
                    </button>
                  );
                })}
              </div>
            )}

            {activePlayer.capitalLost && !hasCapital(gameState, activePlayer.id) && canControlActive && (
              <button
                type="button"
                disabled={
                  activePlayer.gold < getBuildingCost(gameState, 'capital') ||
                  countFarms(gameState, activePlayer.id) < 1
                }
                onClick={() => setBuildSelection({ kind: 'rebuild_capital' })}
                className="cartoon-btn flex items-center gap-2 rounded-xl bg-[#FFD43B] px-4 py-2 font-display text-base"
              >
                <Flag className="w-4 h-4" />
                Rebuild Capital (${getBuildingCost(gameState, 'capital')})
              </button>
            )}

            {premoves.length > 0 && (
              <button
                type="button"
                onClick={clearPremoves}
                className="cartoon-btn rounded-xl bg-[#339AF0] text-white px-3 py-1.5 text-xs font-extrabold"
              >
                Clear {premoves.length} Premove(s)
              </button>
            )}

            {buildSelection && (
              <div className="cartoon-panel flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-extrabold">
                <span>
                  Click highlighted tile to place{' '}
                  {buildSelection.kind === 'unit'
                    ? UNIT_DEFINITIONS[buildSelection.unitType].name
                    : buildSelection.kind === 'building'
                    ? buildSelection.buildingType
                    : 'Capital'}
                </span>
                <button
                  type="button"
                  onClick={() => setBuildSelection(null)}
                  className="rounded bg-[#FF595E] text-white px-2 py-0.5"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Trailer-style bottom spawn/build bar */}
          {showBuildBar && (
            <div className="pointer-events-auto cartoon-panel flex items-center gap-1.5 rounded-2xl p-1.5 max-w-full overflow-x-auto touch-pan-x overscroll-x-contain">
              {/* Structures: Farm, Dock, Bridge */}
              {(['farm', 'dock', 'bridge'] as BuildingType[]).map((bt) => {
                const cost = getBuildingCost(gameState, bt);
                const isSel = buildSelection?.kind === 'building' && buildSelection.buildingType === bt && !buildSelection.builderId;
                const affordable = canControlActive && activePlayer.gold >= cost;
                return (
                  <button
                    key={bt}
                    type="button"
                    disabled={!affordable}
                    onClick={() =>
                      setBuildSelection(isSel ? null : { kind: 'building', buildingType: bt })
                    }
                    title={`Build ${bt} ($${cost})`}
                    aria-label={`Build ${bt} ($${cost})`}
                    className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-[#141414] min-w-[46px] h-[46px] shrink-0 px-1 transition-transform ${
                      isSel ? 'bg-[#FFD43B] -translate-y-1' : 'bg-white hover:bg-[#FFF3BF]'
                    } disabled:opacity-45`}
                  >
                    <PieceSvgIcon type={bt} color={activeColor.piece} size={26} />
                    <span className="text-[10px] font-mono-num font-black leading-none">${cost}</span>
                  </button>
                );
              })}

              <div className="w-0.5 h-8 bg-[#141414]/20 mx-0.5 shrink-0" />

              {/* Units */}
              {enabledUnits.map((uType) => {
                const cost =
                  uType === 'portal' && activePlayer.pendingPortalA ? 0 : getUnitCost(gameState, uType);
                const isSel =
                  (buildSelection?.kind === 'unit' && buildSelection.unitType === uType) ||
                  (uType === 'portal' && buildSelection?.kind === 'building' && buildSelection.buildingType === 'portal');
                const affordable = canControlActive && activePlayer.gold >= cost;
                return (
                  <button
                    key={uType}
                    type="button"
                    disabled={!affordable}
                    onClick={() =>
                      setBuildSelection(
                        isSel
                          ? null
                          : uType === 'portal'
                          ? { kind: 'building', buildingType: 'portal' }
                          : { kind: 'unit', unitType: uType }
                      )
                    }
                    title={`${UNIT_DEFINITIONS[uType].name} ($${cost}) — ${UNIT_DEFINITIONS[uType].shortDesc}`}
                    aria-label={`Spawn ${UNIT_DEFINITIONS[uType].name} ($${cost})`}
                    className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-[#141414] min-w-[46px] h-[46px] shrink-0 px-1 transition-transform ${
                      isSel ? 'bg-[#FFD43B] -translate-y-1' : 'bg-white hover:bg-[#FFF3BF]'
                    } disabled:opacity-45`}
                  >
                    <PieceSvgIcon type={uType} color={activeColor.piece} size={26} />
                    <span className="text-[10px] font-mono-num font-black leading-none">${cost}</span>
                  </button>
                );
              })}

              {isMultiplayer && (
                <button
                  type="button"
                  onClick={() => setShowChat(!showChat)}
                  className="cartoon-btn rounded-xl bg-[#339AF0] text-white px-3 h-[46px] font-extrabold text-xs shrink-0"
                >
                  Chat
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Floating Camera Zoom / Recenter Controls (mobile & desktop friendly) */}
      <div className="fixed right-2.5 sm:right-3 bottom-[86px] sm:bottom-[90px] [@media(max-height:500px)]:bottom-[72px] z-20 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => {
            cameraRef.current = clampCamera(
              { ...cameraRef.current, zoom: cameraRef.current.zoom * 1.2 },
              gameState.width,
              gameState.height
            );
          }}
          aria-label="Zoom In"
          title="Zoom In"
          className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            cameraRef.current = clampCamera(
              { ...cameraRef.current, zoom: cameraRef.current.zoom / 1.2 },
              gameState.width,
              gameState.height
            );
          }}
          aria-label="Zoom Out"
          title="Zoom Out"
          className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => fitCameraToViewport(gameState)}
          aria-label="Fit Map"
          title="Fit Map"
          className="cartoon-btn rounded-xl bg-[#FFFBF0] p-2"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      {/* Turn History Drawer */}
      {showHistory && (
        <aside className="fixed right-3 top-20 z-30 w-[calc(100vw-24px)] sm:w-72 max-h-80 cartoon-panel rounded-2xl p-3 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="font-display text-lg">Turn History</span>
            <button type="button" onClick={() => setShowHistory(false)} className="p-1" aria-label="Close history">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto space-y-1 text-xs font-bold">
            {[...gameState.logs].reverse().slice(0, 40).map((log) => (
              <div key={log.id} className="border-b border-[#141414]/10 pb-1">
                <span className="font-mono-num text-[#141414]/55 mr-1">R{log.round}</span>
                {log.text}
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Multiplayer Chat Drawer */}
      {isMultiplayer && showChat && (
        <aside className="fixed left-3 bottom-20 z-30 w-[calc(100vw-24px)] sm:w-72 cartoon-panel rounded-2xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-display text-lg">Room Chat</span>
            <button type="button" onClick={() => setShowChat(false)} aria-label="Close chat">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="h-36 overflow-y-auto space-y-1 text-xs font-bold bg-white rounded-xl border-2 border-[#141414] p-2">
            {multiplayerChat.map((m) => (
              <div key={m.id}>
                <span style={{ color: PLAYER_COLORS.find((c) => c.id === m.colorId)?.dark ?? '#141414' }}>
                  {m.senderName}:{' '}
                </span>
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-1">
            {['GG!', 'Peace?', 'Nice!', 'Watch out!'].map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => onSendChat?.(em, true)}
                className="rounded-lg border-2 border-[#141414] bg-[#FFE066] px-2 py-0.5 text-[11px] font-extrabold"
              >
                {em}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatText.trim()) return;
              onSendChat?.(chatText.trim(), false);
              setChatText('');
            }}
            className="flex gap-1"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Message..."
              className="flex-1 rounded-lg border-2 border-[#141414] px-2 py-1 text-xs font-bold bg-white"
            />
            <button type="submit" className="cartoon-btn rounded-lg bg-[#8CE94C] px-2.5 py-1 text-xs font-extrabold">
              Send
            </button>
          </form>
        </aside>
      )}

      {/* Diplomacy Modal */}
      {showDiplomacy && (
        <DiplomacyModal
          state={gameState}
          viewerPlayerId={viewerPlayerId}
          onDispatch={dispatchAction}
          onClose={() => setShowDiplomacy(false)}
        />
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="cartoon-panel w-full max-w-md rounded-3xl p-6 text-[#141414]" role="dialog" aria-label="Controls and Shortcuts">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5" />
                <h2 className="font-display text-2xl">Controls & Shortcuts</h2>
              </div>
              <button type="button" onClick={() => setShowHelp(false)} aria-label="Close shortcuts" className="cartoon-btn rounded-xl bg-white p-2">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2 text-sm font-bold">
              <li className="flex justify-between"><span>End Turn</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">Space</kbd></li>
              <li className="flex justify-between"><span>Deselect / Pause</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">Esc</kbd></li>
              <li className="flex justify-between"><span>Undo (Singleplayer)</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">Z</kbd></li>
              <li className="flex justify-between"><span>Toggle Spawn Bar</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">B</kbd></li>
              <li className="flex justify-between"><span>Diplomacy</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">D</kbd></li>
              <li className="flex justify-between"><span>Mute Sound</span><kbd className="rounded border-2 border-[#141414] bg-white px-2">M</kbd></li>
              <li className="flex justify-between"><span>Draw Arrow</span><span className="text-xs">Right-drag / Long-press</span></li>
              <li className="flex justify-between"><span>Premove</span><span className="text-xs">Click piece off-turn</span></li>
            </ul>
            <div className="mt-4 rounded-xl border-2 border-[#141414] bg-[#FFF3BF] p-3 text-xs font-bold">
              <div className="flex items-center gap-1.5 mb-1"><Coins className="w-4 h-4" /> Win & Economy</div>
              Capture enemy Capitals to eliminate rivals. Farms generate +{gameState.config.rules.farmIncome}g/turn.
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && gameState.winnerPlayerIds === null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="cartoon-panel w-full max-w-sm rounded-3xl p-6 text-center space-y-3" role="dialog" aria-label="Game Paused">
            <h2 className="font-display text-3xl">Paused</h2>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="cartoon-btn w-full rounded-xl bg-[#8CE94C] py-2.5 font-display text-xl"
            >
              Resume
            </button>
            <div className="grid grid-cols-2 gap-2">
              {!isMultiplayer && (
                <button
                  type="button"
                  onClick={() => {
                    saveCurrentSingleplayer();
                    setPaused(false);
                  }}
                  className="cartoon-btn flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-bold"
                >
                  <Save className="w-4 h-4" />
                  Save
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setShowHistory(true);
                }}
                className="cartoon-btn flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-bold"
              >
                <History className="w-4 h-4" />
                History
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setShowHelp(true);
                }}
                className="cartoon-btn flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-bold"
              >
                <HelpCircle className="w-4 h-4" />
                Controls
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setShowSettings(true);
                }}
                className="cartoon-btn flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-bold"
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
            </div>
            {!isMultiplayer && (
              <button
                type="button"
                onClick={() => startSingleplayerMatch()}
                className="cartoon-btn w-full rounded-xl bg-[#FFD43B] py-2.5 font-display text-lg"
              >
                Restart Match
              </button>
            )}
            <button
              type="button"
              onClick={exitToMenu}
              className="cartoon-btn w-full rounded-xl bg-[#FF595E] text-white py-2.5 font-display text-lg"
            >
              Exit to Main Menu
            </button>
          </div>
        </div>
      )}

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {gameState.winnerPlayerIds !== null && <GameOverModal state={gameState} />}
    </div>
  );
}
