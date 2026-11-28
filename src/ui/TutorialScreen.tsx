import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { chooseBestAiAction } from '../ai/eval';
import { UNIT_DEFINITIONS, UNIT_ORDER } from '../engine/config';
import { getLegalMovesForPiece, getPieceAt } from '../engine/pieces';
import { applyAction, getActivePlayer, getBuildTiles, getSpawnTilesForUnit } from '../engine/rules';
import { createDefaultSetup, createGameState } from '../engine/state';
import type { GameState, PieceType } from '../engine/types';
import { BoardRenderer } from '../render/boardRenderer';
import { createFittedCamera, screenToTile, type Camera } from '../render/camera';
import { soundEngine } from '../audio/sound';
import { useGameStore } from '../store/useGameStore';
import { PieceSvgIcon } from './PieceSvgIcon';

interface TutorialStage {
  id: string;
  title: string;
  coachIntro: string;
  coachSuccess: string;
  instruction: string;
  goalLabel: string;
  hintText: string;
  allowAllBuilds?: boolean;
  availableBuild?: 'farm' | 'dock' | 'soldier' | 'dragon' | 'rook';
  buildState: () => GameState;
  getHints: (st: GameState) => { x: number; y: number }[];
  checkDone: (st: GameState) => boolean;
}

function CoachPawnAvatar({ mood = 'happy' }: { mood?: 'happy' | 'excited' | 'thinking' }) {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      className="shrink-0 drop-shadow-[0_2px_0_#141414]"
      aria-hidden="true"
    >
      {/* Coach cap */}
      <path d="M18 18 C20 9 44 9 46 18 Z" fill="#FF595E" stroke="#141414" strokeWidth="3" strokeLinejoin="round" />
      <path d="M38 16 L54 19 L50 22 L34 19 Z" fill="#E03131" stroke="#141414" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Pawn head */}
      <circle cx="32" cy="26" r="11" fill="#FFD43B" stroke="#141414" strokeWidth="3" />
      {/* Eyes */}
      <circle cx="28" cy="25" r="1.9" fill="#141414" />
      <circle cx="36" cy="25" r="1.9" fill="#141414" />
      {/* Smile / mouth */}
      {mood === 'excited' ? (
        <path d="M27 29 Q32 35 37 29 Z" fill="#141414" />
      ) : (
        <path d="M28 30 Q32 33 36 30" fill="none" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
      )}
      {/* Collar & body */}
      <path
        d="M24 36 C21 44 17 50 16 56 L48 56 C47 50 43 44 40 36 Z"
        fill="#FFD43B"
        stroke="#141414"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Whistle lanyard */}
      <path d="M27 37 L32 45 L37 37" fill="none" stroke="#141414" strokeWidth="2" />
      <circle cx="32" cy="47" r="3" fill="#E9ECEF" stroke="#141414" strokeWidth="2" />
    </svg>
  );
}

const TUTORIAL_STAGES: TutorialStage[] = [
  {
    id: 'move_claim',
    title: '1. Move & Claim Land',
    coachIntro: "Hey Commander! I'm Coach Pawn! Click your yellow Knight and hop onto the grey island tile to claim territory!",
    coachSuccess: 'Boom! Landing on grey land paints it yellow and boosts your gold income!',
    instruction: 'Select your Knight and move onto neutral land to claim it.',
    goalLabel: 'Move your Knight onto neutral grey land.',
    hintText: 'Click your Knight on the yellow territory, then tap one of the glowing grey land dots.',
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 12;
      const st = createGameState(setup);
      st.pieces = st.pieces.filter((p) => p.owner === 1 && p.type === 'knight');
      return st;
    },
    getHints: (st) => {
      const k = st.pieces.find((p) => p.owner === 1 && p.type === 'knight');
      if (!k) return [];
      const moves = getLegalMovesForPiece(st, k).filter((m) => st.tiles[m.y][m.x].owner === null);
      return moves.slice(0, 2).map((m) => ({ x: m.x, y: m.y }));
    },
    checkDone: (st) => {
      let owned = 0;
      for (const row of st.tiles) for (const t of row) if (t.owner === 1) owned++;
      return owned > 9;
    },
  },
  {
    id: 'build_farm',
    title: '2. Build a Farm (+Gold)',
    coachIntro: 'Territories need gold! Tap "Build Farm ($4)" below, then click an empty yellow tile around your Capital.',
    coachSuccess: 'Sweet harvest! Every Farm gives +3g per turn — build Farms early in real matches!',
    instruction: 'Build a Farm on any empty tile you own.',
    goalLabel: 'Construct 1 Farm on your yellow territory.',
    hintText: 'Click "Build Farm ($4)", then click a highlighted green square in your yellow territory.',
    availableBuild: 'farm',
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 12;
      return createGameState(setup);
    },
    getHints: (st) => getBuildTiles(st, 1, 'farm').slice(0, 2),
    checkDone: (st) => st.tiles.some((r) => r.some((t) => t.building?.type === 'farm' && t.building.owner === 1)),
  },
  {
    id: 'spawn_army',
    title: '3. Spawn Reinforcements',
    coachIntro: 'Now let’s grow our army! Tap "Spawn Soldier ($2)" and deploy one on an empty tile next to your Capital.',
    coachSuccess: 'Soldier ready for duty! Reach the enemy map edge with a Soldier to promote it into a Queen!',
    instruction: 'Spawn a Soldier next to your Capital.',
    goalLabel: 'Spawn 1 Soldier on a highlighted tile.',
    hintText: 'Click "Spawn Soldier ($2)", then tap any glowing tile adjacent to your Capital.',
    availableBuild: 'soldier',
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 12;
      const st = createGameState(setup);
      st.pieces = st.pieces.filter((p) => p.type === 'rook');
      return st;
    },
    getHints: (st) => getSpawnTilesForUnit(st, 1, 'soldier').slice(0, 2),
    checkDone: (st) => st.pieces.some((p) => p.owner === 1 && p.type === 'soldier'),
  },
  {
    id: 'naval_boat',
    title: '4. Embark & Sail a Boat',
    coachIntro: 'Water blocking the way? I built a Dock and Boat! Move your Soldier onto the Boat, then sail across to the far shore!',
    coachSuccess: 'Ahoy, Admiral! Boats let any land piece cross oceans and invade islands!',
    instruction: 'Move your Soldier onto the Boat, then sail the Boat onto water or enemy land.',
    goalLabel: 'Board the Boat with your Soldier (or sail across water).',
    hintText: 'Click your Soldier next to the water and move onto the wooden Boat floating beside your Dock.',
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 14;
      const st = createGameState(setup);
      // Place coastal tile + Dock + Boat + Soldier right by the central channel
      st.tiles[5][9].owner = 1;
      st.tiles[5][10].owner = 1;
      st.tiles[5][10].building = { type: 'dock', owner: 1 };
      st.pieces = st.pieces.filter((p) => !(p.x === 9 && p.y === 5) && !(p.x === 11 && p.y === 5));
      st.pieces.push(
        { id: 'tut_sol_boat', type: 'soldier', owner: 1, x: 9, y: 5, hasMoved: false, cargo: null },
        { id: 'tut_boat', type: 'boat', owner: 1, x: 11, y: 5, hasMoved: false, cargo: null }
      );
      return st;
    },
    getHints: (st) => {
      const boat = st.pieces.find((p) => p.id === 'tut_boat');
      if (boat && boat.cargo) {
        return getLegalMovesForPiece(st, boat).slice(0, 3).map((m) => ({ x: m.x, y: m.y }));
      }
      return boat ? [{ x: boat.x, y: boat.y }] : [];
    },
    checkDone: (st) => {
      const boat = st.pieces.find((p) => p.id === 'tut_boat');
      return Boolean(boat && (boat.cargo !== null || boat.x !== 11 || boat.y !== 5));
    },
  },
  {
    id: 'special_dragon',
    title: '5. Unleash Special Units',
    coachIntro: 'Chess Conquer adds Dragons, Airplanes, Catapults, Spiders, Snakes, Portals & Nukes! Spawn a Dragon ($12) now!',
    coachSuccess: 'Roar! Dragons copy the movement of any adjacent enemy unit — super deadly in close quarters!',
    instruction: 'Spend 12g to summon a mighty Dragon on your territory.',
    goalLabel: 'Spawn 1 Dragon using the button below.',
    hintText: 'Click "Spawn Dragon ($12)", then tap a glowing square next to your Capital.',
    availableBuild: 'dragon',
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 18;
      const st = createGameState(setup);
      st.pieces = st.pieces.filter((p) => p.type !== 'knight');
      return st;
    },
    getHints: (st) => getSpawnTilesForUnit(st, 1, 'dragon').slice(0, 2),
    checkDone: (st) => st.pieces.some((p) => p.owner === 1 && p.type === 'dragon'),
  },
  {
    id: 'coach_skirmish',
    title: '6. Coach Skirmish: Win!',
    coachIntro: 'Final exam! We have a bridgehead right outside Crimson Bot’s Capital! Capture their red Capital to win!',
    coachSuccess: 'VICTORY! You mastered Chess Conquer with Coach Pawn! You are ready for Singleplayer & Multiplayer!',
    instruction: 'Capture Crimson Bot’s Capital (red castle) to win the match! Use End Turn if needed.',
    goalLabel: 'Capture the enemy red Capital to win!',
    hintText: 'Move your Rook or Queen straight across toward the red castle at the top-right island!',
    allowAllBuilds: true,
    buildState: () => {
      const setup = createDefaultSetup('duel_island');
      setup.startingGold = 20;
      const st = createGameState(setup);
      // Give player a strong forward force near the center bridge to make the final skirmish brisk and rewarding
      for (let x = 9; x <= 14; x++) {
        st.tiles[7][x].owner = 1;
      }
      st.pieces.push(
        { id: 'tut_fin_q', type: 'queen', owner: 1, x: 14, y: 7, hasMoved: false, cargo: null },
        { id: 'tut_fin_r', type: 'rook', owner: 1, x: 13, y: 7, hasMoved: false, cargo: null }
      );
      return st;
    },
    getHints: (st) => {
      const p2 = st.players.find((p) => p.id === 2);
      return p2 ? [{ x: p2.startX, y: p2.startY }] : [];
    },
    checkDone: (st) => st.winnerPlayerIds?.includes(1) ?? false,
  },
];

const COACH_TIPS_SECTIONS = [
  {
    title: 'Economy & Territory Tips',
    color: '#FFE066',
    tips: [
      'Build 2–3 Farms early ($4 each) — each Farm pays +3g every turn.',
      'Sliding pieces (Rook, Bishop, Queen) claim every neutral grey tile they pass through!',
      'Capture neutral grey Rooks on the map for an instant +2g bounty.',
      'Every 4 owned land tiles gives +1g passive income each turn.',
    ],
  },
  {
    title: 'Combat & Capital Rules',
    color: '#FF922B',
    tips: [
      'There is NO check or checkmate — capture the enemy Capital directly to strike them down.',
      'Move each piece once per turn in any order. You can spawn units and move them on the same turn!',
      'Soldiers promote into a Queen if they reach the far edge of the map.',
      'If your Capital is lost, you survive ONLY if you own a Farm and pay $8g to rebuild it.',
    ],
  },
  {
    title: 'Naval, Bridges & Portals',
    color: '#74C0FC',
    tips: [
      'Build a Dock ($5) on coastal land to spawn Boats ($3) on adjacent water.',
      'Move any land unit onto a friendly Boat to embark, sail across oceans, and disembark onto land.',
      'Bridges ($4) let land units walk straight across narrow 1-tile channels like on World Map!',
      'Portals ($8) come in A + B pairs — step into Portal A to teleport directly out of Portal B.',
    ],
  },
  {
    title: 'Diplomacy & Special Units',
    color: '#8CE94C',
    tips: [
      'Send Peace treaties or Alliances in Diplomacy (D). Allies share Fog of War vision & planning arrows!',
      'Nukes ($10) arm in place and detonate a 3×3 blast after 1 full round — clear friendly troops out!',
      'Spiders spin slowing webs; Snakes poison tiles for 3 turns; Catapults lob shots 2–3 tiles without moving.',
      'In Multiplayer, copy the 5-character room code or invite link so friends can join from any device!',
    ],
  },
];

export function TutorialScreen() {
  const setScreen = useGameStore((s) => s.setScreen);
  const settings = useGameStore((s) => s.settings);
  const [tab, setTab] = useState<'coach' | 'tips'>('coach');
  const [stageIdx, setStageIdx] = useState(0);
  const stage = TUTORIAL_STAGES[stageIdx];

  const [state, setState] = useState<GameState>(() => stage.buildState());
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [buildMode, setBuildMode] = useState<'none' | 'farm' | 'dock' | 'soldier' | 'rook' | 'dragon'>('none');
  const [coachMessage, setCoachMessage] = useState<string>(stage.coachIntro);
  const [showHint, setShowHint] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<BoardRenderer>(new BoardRenderer());
  const cameraRef = useRef<Camera>(createFittedCamera(state.width, state.height, 840, 560, 40));

  const fitCamera = (st: GameState) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 40 ? rect.width : window.innerWidth;
    const h = rect && rect.height > 40 ? rect.height : Math.max(220, window.innerHeight * 0.55);
    cameraRef.current = createFittedCamera(st.width, st.height, w, h, w < 640 ? 16 : 36);
  };

  useEffect(() => {
    const nextSt = stage.buildState();
    setState(nextSt);
    setSelectedPieceId(null);
    setBuildMode('none');
    setShowHint(false);
    setCoachMessage(stage.coachIntro);
    fitCamera(nextSt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageIdx]);

  const completed = stage.checkDone(state);

  useEffect(() => {
    if (completed) {
      setCoachMessage(stage.coachSuccess);
    }
  }, [completed, stage.coachSuccess]);

  // Run Crimson Bot turn automatically during Coach Skirmish if player ends turn
  useEffect(() => {
    const active = getActivePlayer(state);
    if (stage.id !== 'coach_skirmish' || active.id !== 2 || state.winnerPlayerIds !== null) return;

    const timer = window.setTimeout(() => {
      const act = chooseBestAiAction(state, 2, 'easy');
      const res = applyAction(state, act);
      if (!res.error) {
        rendererRef.current.ingestEvents(res.state);
        setState(res.state);
        if (act.type === 'END_TURN') {
          setCoachMessage("Your turn! Move your pieces and press toward Crimson Bot's red castle!");
        }
      }
    }, 340);

    return () => window.clearTimeout(timer);
  }, [stage.id, state]);

  const legalMoves = useMemo(() => {
    if (!selectedPieceId) return [];
    const p = state.pieces.find((pc) => pc.id === selectedPieceId);
    return p ? getLegalMovesForPiece(state, p) : [];
  }, [selectedPieceId, state]);

  const buildTargets = useMemo(() => {
    if (buildMode === 'farm' || buildMode === 'dock') return getBuildTiles(state, 1, buildMode);
    if (buildMode === 'soldier' || buildMode === 'rook' || buildMode === 'dragon') {
      return getSpawnTilesForUnit(state, 1, buildMode);
    }
    return [];
  }, [buildMode, state]);

  const activeHints = useMemo(() => {
    if (!showHint && stageIdx > 0) return [];
    return stage.getHints(state);
  }, [showHint, stage, stageIdx, state]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const extrasRef = useRef({ selectedPieceId, legalMoves, buildTargets, highlights: activeHints });
  extrasRef.current = { selectedPieceId, legalMoves, buildTargets, highlights: activeHints };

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
      if (rect.width > 40 && rect.height > 40) {
        cameraRef.current = createFittedCamera(
          stateRef.current.width,
          stateRef.current.height,
          rect.width,
          rect.height,
          rect.width < 640 ? 16 : 36
        );
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      rendererRef.current.tick(dt, 1);
      const rect = canvas.getBoundingClientRect();
      const ex = extrasRef.current;
      rendererRef.current.render(ctx, stateRef.current, cameraRef.current, rect.width, rect.height, now / 1000, {
        selectedPieceId: ex.selectedPieceId,
        legalMoves: ex.legalMoves,
        highlightBuildTiles: ex.buildTargets,
        premoveTargets: [],
        arrows: [],
        draftArrow: null,
        visibleTiles: null,
        showCoordinates: false,
        colorblindPatterns: false,
        hoverTile: null,
        tutorialHighlights: ex.highlights,
      });
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [tab]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (getActivePlayer(state).id !== 1 || state.winnerPlayerIds !== null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const { tx, ty } = screenToTile(
      cameraRef.current,
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height
    );

    if ((buildMode === 'farm' || buildMode === 'dock') && buildTargets.some((t) => t.x === tx && t.y === ty)) {
      const res = applyAction(state, { type: 'BUILD_STRUCTURE', playerId: 1, buildingType: buildMode, x: tx, y: ty });
      if (!res.error) {
        soundEngine.setConfig(settings.muted, settings.volume);
        soundEngine.play('build');
        rendererRef.current.ingestEvents(res.state);
        setState(res.state);
        setBuildMode('none');
      } else {
        setCoachMessage(`Oops: ${res.error}`);
      }
      return;
    }

    if ((buildMode === 'soldier' || buildMode === 'rook' || buildMode === 'dragon') && buildTargets.some((t) => t.x === tx && t.y === ty)) {
      const res = applyAction(state, { type: 'SPAWN_UNIT', playerId: 1, unitType: buildMode as PieceType, x: tx, y: ty });
      if (!res.error) {
        soundEngine.setConfig(settings.muted, settings.volume);
        soundEngine.play('spawn');
        rendererRef.current.ingestEvents(res.state);
        setState(res.state);
        setBuildMode('none');
      } else {
        setCoachMessage(`Oops: ${res.error}`);
      }
      return;
    }

    if (selectedPieceId && legalMoves.some((m) => m.x === tx && m.y === ty)) {
      const res = applyAction(state, { type: 'MOVE_PIECE', playerId: 1, pieceId: selectedPieceId, toX: tx, toY: ty });
      if (!res.error) {
        soundEngine.setConfig(settings.muted, settings.volume);
        soundEngine.play('move');
        rendererRef.current.ingestEvents(res.state);
        setState(res.state);
        setSelectedPieceId(null);
        if (!stage.checkDone(res.state)) {
          const remaining = res.state.pieces.filter((pc) => pc.owner === 1 && !pc.hasMoved).length;
          if (stage.id === 'coach_skirmish' && remaining === 0) {
            setCoachMessage('All units moved! Tap "End Turn" so we can build gold and go again!');
          } else if (stage.id === 'naval_boat') {
            setCoachMessage('Nice! Now click the Boat to sail across the water!');
          }
        }
      }
      return;
    }

    const p = getPieceAt(state, tx, ty);
    if (p && p.owner === 1 && !p.hasMoved) {
      setSelectedPieceId(p.id);
      if (p.type === 'knight') setCoachMessage('Great! Now tap a glowing dot to leap and claim that tile!');
      else if (p.type === 'boat') setCoachMessage('Tap any glowing water or shore tile to sail the Boat!');
      else if (p.type === 'queen' || p.type === 'rook') setCoachMessage('Slide straight across the board to claim land or strike!');
    } else {
      setSelectedPieceId(null);
    }
  };

  const resetStage = () => {
    const nextSt = stage.buildState();
    setState(nextSt);
    setSelectedPieceId(null);
    setBuildMode('none');
    setShowHint(false);
    setCoachMessage(stage.coachIntro);
  };

  const p1 = state.players.find((p) => p.id === 1);
  const isP1Turn = getActivePlayer(state).id === 1;

  return (
    <div className="w-full h-full flex flex-col bg-[#55A9D3] overflow-hidden">
      <header className="cartoon-panel rounded-none border-x-0 border-t-0 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2 sm:gap-3">
          <button type="button" onClick={() => setScreen('title')} className="cartoon-btn rounded-xl bg-white p-2" aria-label="Back to menu">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-xl sm:text-3xl">Tutorial & Tips</h1>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setTab('coach')}
            className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-extrabold ${
              tab === 'coach' ? 'bg-[#FFD43B]' : 'bg-white'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Coach Match
          </button>
          <button
            type="button"
            onClick={() => setTab('tips')}
            className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-extrabold ${
              tab === 'tips' ? 'bg-[#8CE94C]' : 'bg-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Complete Tips
          </button>
        </div>
      </header>

      {tab === 'coach' ? (
        <div className="flex-1 flex flex-col md:grid md:grid-cols-12 overflow-hidden">
          <div className="h-[42dvh] min-h-[190px] md:h-auto md:col-span-7 lg:col-span-8 relative">
            <canvas ref={canvasRef} onClick={handleCanvasClick} className="w-full h-full block cursor-pointer touch-none" />
            <div className="absolute top-2.5 left-2.5 rounded-xl border-2 border-[#141414] bg-[#FFFBF0]/95 px-2.5 py-1 text-xs font-extrabold shadow-[0_2px_0_#141414]">
              Lesson {stageIdx + 1}/{TUTORIAL_STAGES.length} · Gold: ${p1?.gold ?? 0}
            </div>
          </div>

          <aside className="flex-1 md:col-span-5 lg:col-span-4 cartoon-panel rounded-none border-x-0 border-b-0 md:border-y-0 md:border-r-0 p-3 sm:p-4 flex flex-col justify-between overflow-y-auto gap-3">
            <div className="space-y-3">
              {/* Coach Pawn Speech Bubble */}
              <div className="flex items-start gap-2.5 rounded-2xl border-2 border-[#141414] bg-[#FFF3BF] p-2.5 sm:p-3 shadow-[0_3px_0_#141414]">
                <CoachPawnAvatar mood={completed ? 'excited' : 'happy'} />
                <div className="min-w-0">
                  <div className="font-display text-sm text-[#E04848] flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Coach Pawn
                  </div>
                  <p className="text-xs sm:text-sm font-bold leading-snug text-[#141414] mt-0.5">{coachMessage}</p>
                </div>
              </div>

              <div>
                <h2 className="font-display text-lg sm:text-xl">{stage.title}</h2>
                <p className="text-xs font-bold text-[#141414]/80 mt-0.5">{stage.instruction}</p>
              </div>

              <div
                className={`rounded-xl border-2 border-[#141414] p-2.5 text-xs font-extrabold flex items-center gap-2 ${
                  completed ? 'bg-[#8CE94C]' : 'bg-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{completed ? 'Completed! Tap Next to advance.' : stage.goalLabel}</span>
              </div>

              {showHint && !completed && (
                <div className="rounded-xl border-2 border-[#141414] bg-[#D0EBFF] px-3 py-2 text-xs font-bold">
                  <strong>Coach Hint:</strong> {stage.hintText}
                </div>
              )}

              {/* Contextual Build / Spawn / Action Controls */}
              <div className="flex flex-wrap gap-1.5">
                {(stage.availableBuild === 'farm' || stage.allowAllBuilds) && (
                  <button
                    type="button"
                    disabled={!isP1Turn || (p1?.gold ?? 0) < 4}
                    onClick={() => setBuildMode(buildMode === 'farm' ? 'none' : 'farm')}
                    className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-display text-sm ${
                      buildMode === 'farm' ? 'bg-[#FFD43B]' : 'bg-white'
                    }`}
                  >
                    <PieceSvgIcon type="farm" size={20} />
                    Build Farm ($4)
                  </button>
                )}

                {stage.allowAllBuilds && (
                  <button
                    type="button"
                    disabled={!isP1Turn || (p1?.gold ?? 0) < 5}
                    onClick={() => setBuildMode(buildMode === 'dock' ? 'none' : 'dock')}
                    className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-display text-sm ${
                      buildMode === 'dock' ? 'bg-[#FFD43B]' : 'bg-white'
                    }`}
                  >
                    <PieceSvgIcon type="dock" size={20} />
                    Dock ($5)
                  </button>
                )}

                {(stage.availableBuild === 'soldier' || stage.allowAllBuilds) && (
                  <button
                    type="button"
                    disabled={!isP1Turn || (p1?.gold ?? 0) < 2}
                    onClick={() => setBuildMode(buildMode === 'soldier' ? 'none' : 'soldier')}
                    className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-display text-sm ${
                      buildMode === 'soldier' ? 'bg-[#FFD43B]' : 'bg-white'
                    }`}
                  >
                    <PieceSvgIcon type="soldier" size={20} />
                    Spawn Soldier ($2)
                  </button>
                )}

                {stage.allowAllBuilds && (
                  <button
                    type="button"
                    disabled={!isP1Turn || (p1?.gold ?? 0) < 5}
                    onClick={() => setBuildMode(buildMode === 'rook' ? 'none' : 'rook')}
                    className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-display text-sm ${
                      buildMode === 'rook' ? 'bg-[#FFD43B]' : 'bg-white'
                    }`}
                  >
                    <PieceSvgIcon type="rook" size={20} />
                    Rook ($5)
                  </button>
                )}

                {(stage.availableBuild === 'dragon' || stage.allowAllBuilds) && (
                  <button
                    type="button"
                    disabled={!isP1Turn || (p1?.gold ?? 0) < 12}
                    onClick={() => setBuildMode(buildMode === 'dragon' ? 'none' : 'dragon')}
                    className={`cartoon-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-display text-sm ${
                      buildMode === 'dragon' ? 'bg-[#FFD43B]' : 'bg-white'
                    }`}
                  >
                    <PieceSvgIcon type="dragon" size={20} />
                    Spawn Dragon ($12)
                  </button>
                )}

                {stage.id === 'coach_skirmish' && !completed && (
                  <button
                    type="button"
                    disabled={!isP1Turn}
                    onClick={() => {
                      const res = applyAction(state, { type: 'END_TURN', playerId: 1 });
                      if (!res.error) {
                        rendererRef.current.ingestEvents(res.state);
                        setState(res.state);
                        setSelectedPieceId(null);
                        setBuildMode('none');
                        setCoachMessage('Crimson Bot is moving...');
                      }
                    }}
                    className="cartoon-btn rounded-xl bg-[#FF922B] px-3 py-1.5 font-display text-sm"
                  >
                    {isP1Turn ? 'End Turn' : 'Bot Thinking…'}
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#141414]/10">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={stageIdx === 0}
                  onClick={() => setStageIdx((i) => Math.max(0, i - 1))}
                  className="cartoon-btn rounded-xl bg-white px-2.5 py-1.5 font-bold text-xs"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={resetStage}
                  title="Reset lesson"
                  aria-label="Reset lesson"
                  className="cartoon-btn rounded-xl bg-white p-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHint(true);
                    setCoachMessage(stage.hintText);
                  }}
                  className="cartoon-btn flex items-center gap-1 rounded-xl bg-[#D0EBFF] px-2.5 py-1.5 font-bold text-xs"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Hint
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {!completed && stageIdx < TUTORIAL_STAGES.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setStageIdx((i) => i + 1)}
                    className="cartoon-btn flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 font-bold text-xs"
                  >
                    Skip
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                )}

                {stageIdx < TUTORIAL_STAGES.length - 1 ? (
                  <button
                    type="button"
                    disabled={!completed}
                    onClick={() => setStageIdx((i) => i + 1)}
                    className="cartoon-btn flex items-center gap-1 rounded-xl bg-[#8CE94C] px-4 py-1.5 font-display text-base"
                  >
                    Next
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setScreen('setup')}
                    className="cartoon-btn rounded-xl bg-[#FFD43B] px-4 py-1.5 font-display text-base"
                  >
                    Play Now!
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Coach Pawn Intro Banner */}
            <div className="cartoon-panel rounded-3xl p-4 flex items-center gap-4 bg-[#FFF3BF]">
              <CoachPawnAvatar mood="excited" />
              <div>
                <h2 className="font-display text-2xl">Coach Pawn’s Complete Field Guide</h2>
                <p className="text-sm font-bold text-[#141414]/80">
                  Master economy, chess tactics, naval invasions, special units, and diplomacy to dominate Chess Conquer!
                </p>
              </div>
            </div>

            {/* Strategy Tips Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {COACH_TIPS_SECTIONS.map((sec) => (
                <div key={sec.title} className="cartoon-panel rounded-2xl p-4 space-y-2">
                  <div
                    className="inline-block rounded-xl border-2 border-[#141414] px-3 py-1 font-display text-lg"
                    style={{ backgroundColor: sec.color }}
                  >
                    {sec.title}
                  </div>
                  <ul className="space-y-1.5 text-xs sm:text-sm font-bold text-[#141414]/85 list-disc pl-5">
                    {sec.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* Full 14-Unit Almanac */}
            <div className="cartoon-panel rounded-3xl p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-2xl">All 14 Units & Special Pieces</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {UNIT_ORDER.map((u) => (
                  <div key={u} className="flex items-center gap-2.5 rounded-xl border-2 border-[#141414] bg-white p-2.5 text-xs">
                    <PieceSvgIcon type={u} size={28} />
                    <div>
                      <div className="font-extrabold">
                        {UNIT_DEFINITIONS[u].name} (${UNIT_DEFINITIONS[u].cost})
                      </div>
                      <div className="text-[11px] text-[#141414]/75">{UNIT_DEFINITIONS[u].fullDesc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
