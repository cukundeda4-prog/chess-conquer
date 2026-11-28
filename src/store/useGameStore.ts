import { create } from 'zustand';
import { APP_CONFIG } from '../config';
import { getDefaultRulesForMode } from '../engine/config';
import { getMapById } from '../engine/maps';
import { applyAction, getActivePlayer } from '../engine/rules';
import { createDefaultSetup, createGameState } from '../engine/state';
import type {
  BuildingType,
  GameAction,
  GameSetupConfig,
  GameState,
  MapDefinition,
  PieceType,
  ReplayData,
  UserSettings,
} from '../engine/types';
import type { PlanningArrow } from '../net/protocol';
import { soundEngine } from '../audio/sound';

export type ScreenType = 'title' | 'setup' | 'lobby' | 'playing' | 'editor' | 'replay' | 'tutorial';

export interface PremoveItem {
  pieceId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export type BuildSelection =
  | { kind: 'unit'; unitType: PieceType }
  | { kind: 'building'; buildingType: BuildingType; builderId?: string }
  | { kind: 'rebuild_capital' }
  | null;

const DEFAULT_SETTINGS: UserSettings = {
  muted: false,
  volume: 0.65,
  colorblindPatterns: false,
  showCoordinates: false,
  animationSpeed: 'normal',
  language: 'EN',
};

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

interface GameStoreState {
  screen: ScreenType;
  settings: UserSettings;
  customMaps: MapDefinition[];
  replays: ReplayData[];
  setup: GameSetupConfig;
  gameState: GameState | null;
  undoStack: GameState[];
  isMultiplayer: boolean;
  localPlayerId: number | null;
  selectedPieceId: string | null;
  buildSelection: BuildSelection;
  premoves: PremoveItem[];
  arrows: PlanningArrow[];
  alliedArrows: Record<number, PlanningArrow[]>;
  paused: boolean;
  showSettings: boolean;
  showHelp: boolean;
  showDiplomacy: boolean;
  showHistory: boolean;
  showMinimap: boolean;
  toast: string | null;
  hasSavedSpGame: boolean;
  pendingRoomCode: string | null;

  setScreen: (screen: ScreenType) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setSetup: (updater: (prev: GameSetupConfig) => GameSetupConfig) => void;
  startSingleplayerMatch: (overrideSetup?: GameSetupConfig) => void;
  quickStartSingleplayer: () => void;
  loadSavedSingleplayer: () => boolean;
  saveCurrentSingleplayer: () => void;
  dispatchLocalAction: (action: GameAction) => boolean;
  setNetworkGameState: (state: GameState, localSlotId: number | null) => void;
  undoLastAction: () => void;
  setSelectedPieceId: (id: string | null) => void;
  setBuildSelection: (sel: BuildSelection) => void;
  addPremove: (item: PremoveItem) => void;
  clearPremoves: () => void;
  setArrows: (arrows: PlanningArrow[]) => void;
  setAlliedArrows: (playerId: number, arrows: PlanningArrow[]) => void;
  setPaused: (paused: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowHelp: (show: boolean) => void;
  setShowDiplomacy: (show: boolean) => void;
  setShowHistory: (show: boolean) => void;
  setShowMinimap: (show: boolean) => void;
  showToast: (msg: string) => void;
  saveCustomMap: (map: MapDefinition) => void;
  deleteCustomMap: (mapId: string) => void;
  saveReplay: (replay: ReplayData) => void;
  importReplay: (replay: ReplayData) => void;
  deleteReplay: (id: string) => void;
  setPendingRoomCode: (code: string | null) => void;
  exitToMenu: () => void;
}

const initialSettings = { ...DEFAULT_SETTINGS, ...loadJson<Partial<UserSettings>>(APP_CONFIG.storageKeys.settings, {}) };
soundEngine.setConfig(initialSettings.muted, initialSettings.volume);

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'title',
  settings: initialSettings,
  customMaps: loadJson<MapDefinition[]>(APP_CONFIG.storageKeys.customMaps, []),
  replays: loadJson<ReplayData[]>(APP_CONFIG.storageKeys.replays, []),
  setup: createDefaultSetup('duel_island'),
  gameState: null,
  undoStack: [],
  isMultiplayer: false,
  localPlayerId: null,
  selectedPieceId: null,
  buildSelection: null,
  premoves: [],
  arrows: [],
  alliedArrows: {},
  paused: false,
  showSettings: false,
  showHelp: false,
  showDiplomacy: false,
  showHistory: false,
  showMinimap: true,
  toast: null,
  hasSavedSpGame: typeof window !== 'undefined' && Boolean(window.localStorage.getItem(APP_CONFIG.storageKeys.savedGame)),
  pendingRoomCode: null,

  setScreen: (screen) => {
    soundEngine.play('click');
    set({ screen, paused: false });
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    soundEngine.setConfig(next.muted, next.volume);
    saveJson(APP_CONFIG.storageKeys.settings, next);
    set({ settings: next });
  },

  setSetup: (updater) => {
    set((s) => ({ setup: updater(s.setup) }));
  },

  startSingleplayerMatch: (overrideSetup) => {
    const setup = overrideSetup ?? get().setup;
    const state = createGameState(setup, get().customMaps);
    soundEngine.play('turnStart');
    set({
      setup,
      gameState: state,
      undoStack: [],
      isMultiplayer: false,
      localPlayerId: null,
      selectedPieceId: null,
      buildSelection: null,
      premoves: [],
      arrows: [],
      alliedArrows: {},
      paused: false,
      screen: 'playing',
    });
  },

  quickStartSingleplayer: () => {
    const setup = createDefaultSetup('duel_island');
    setup.mode = 'advanced';
    setup.rules = getDefaultRulesForMode('advanced');
    get().startSingleplayerMatch(setup);
  },

  saveCurrentSingleplayer: () => {
    const { gameState, setup, isMultiplayer } = get();
    if (!gameState || isMultiplayer) return;
    saveJson(APP_CONFIG.storageKeys.savedGame, { setup, gameState });
    set({ hasSavedSpGame: true });
    get().showToast('Game saved locally!');
  },

  loadSavedSingleplayer: () => {
    const saved = loadJson<{ setup: GameSetupConfig; gameState: GameState } | null>(
      APP_CONFIG.storageKeys.savedGame,
      null
    );
    if (!saved || !saved.gameState) return false;
    soundEngine.play('turnStart');
    set({
      setup: saved.setup,
      gameState: saved.gameState,
      undoStack: [],
      isMultiplayer: false,
      localPlayerId: null,
      selectedPieceId: null,
      buildSelection: null,
      premoves: [],
      arrows: [],
      paused: false,
      screen: 'playing',
    });
    return true;
  },

  dispatchLocalAction: (action) => {
    const { gameState, undoStack, isMultiplayer } = get();
    if (!gameState) return false;

    const res = applyAction(gameState, action);
    if (res.error) {
      get().showToast(res.error);
      return false;
    }

    // Play matched WebAudio FX
    if (action.type === 'END_TURN') {
      soundEngine.play('turnStart');
    } else if (action.type === 'BUILD_STRUCTURE' || action.type === 'REBUILD_CAPITAL') {
      soundEngine.play('build');
    } else if (action.type === 'SPAWN_UNIT') {
      soundEngine.play('spawn');
    } else if (action.type === 'MOVE_PIECE') {
      const hasNuke = res.state.lastEvents.some((e) => e.kind === 'nuke');
      const hasPortal = res.state.lastEvents.some((e) => e.kind === 'portal');
      const hasCapture = res.state.lastEvents.some((e) => e.kind === 'capture');
      if (hasNuke) soundEngine.play('explosion');
      else if (hasPortal) soundEngine.play('portal');
      else if (hasCapture) soundEngine.play('capture');
      else soundEngine.play('move');
    }

    if (res.state.lastEvents.some((e) => e.kind === 'nuke')) {
      soundEngine.play('explosion');
    }
    if (res.state.winnerPlayerIds !== null) {
      soundEngine.play('victory');
      // Auto-save replay when match concludes
      const map = getMapById(gameState.mapId, get().customMaps);
      const winnerNames =
        res.state.winnerPlayerIds.length > 0
          ? res.state.players
              .filter((p) => res.state.winnerPlayerIds?.includes(p.id))
              .map((p) => p.name)
              .join(' & ')
          : 'Draw';
      const replay: ReplayData = {
        id: `rep_${Date.now()}`,
        title: `${map.name} (${res.state.round} rounds)`,
        createdAt: Date.now(),
        map,
        setup: get().setup,
        actions: res.state.actionLog,
        winnerLabel: winnerNames,
        rounds: res.state.round,
      };
      get().saveReplay(replay);
    }

    const activeAfter = getActivePlayer(res.state);
    const activeChanged = activeAfter.id !== getActivePlayer(gameState).id;

    set({
      gameState: res.state,
      undoStack: !isMultiplayer ? [...undoStack.slice(-60), gameState] : [],
      selectedPieceId: action.type === 'MOVE_PIECE' || action.type === 'END_TURN' ? null : get().selectedPieceId,
      buildSelection: action.type === 'END_TURN' ? null : get().buildSelection,
      arrows: activeChanged ? [] : get().arrows,
    });
    return true;
  },

  setNetworkGameState: (nextState, localSlotId) => {
    const prev = get().gameState;
    if (nextState.lastEvents.some((e) => e.kind === 'nuke')) soundEngine.play('explosion');
    else if (nextState.lastEvents.some((e) => e.kind === 'capture')) soundEngine.play('capture');
    else if (nextState.lastEvents.some((e) => e.kind === 'move')) soundEngine.play('move');
    else if (prev && getActivePlayer(prev).id !== getActivePlayer(nextState).id) soundEngine.play('turnStart');

    if (nextState.winnerPlayerIds !== null && (!prev || prev.winnerPlayerIds === null)) {
      soundEngine.play('victory');
    }

    const activeChanged = prev ? getActivePlayer(prev).id !== getActivePlayer(nextState).id : false;

    set({
      gameState: nextState,
      isMultiplayer: true,
      localPlayerId: localSlotId,
      screen: 'playing',
      arrows: activeChanged ? [] : get().arrows,
      selectedPieceId: activeChanged ? null : get().selectedPieceId,
    });
  },

  undoLastAction: () => {
    const { undoStack, isMultiplayer } = get();
    if (isMultiplayer || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    soundEngine.play('click');
    set({
      gameState: prev,
      undoStack: undoStack.slice(0, -1),
      selectedPieceId: null,
      buildSelection: null,
    });
  },

  setSelectedPieceId: (id) => set({ selectedPieceId: id }),
  setBuildSelection: (sel) => set({ buildSelection: sel, selectedPieceId: null }),
  addPremove: (item) =>
    set((s) => ({
      premoves: [...s.premoves.filter((p) => p.pieceId !== item.pieceId), item],
    })),
  clearPremoves: () => set({ premoves: [] }),
  setArrows: (arrows) => set({ arrows }),
  setAlliedArrows: (playerId, arrows) =>
    set((s) => ({ alliedArrows: { ...s.alliedArrows, [playerId]: arrows } })),
  setPaused: (paused) => set({ paused }),
  setShowSettings: (show) => set({ showSettings: show }),
  setShowHelp: (show) => set({ showHelp: show }),
  setShowDiplomacy: (show) => set({ showDiplomacy: show }),
  setShowHistory: (show) => set({ showHistory: show }),
  setShowMinimap: (show) => set({ showMinimap: show }),

  showToast: (msg) => {
    set({ toast: msg });
    window.setTimeout(() => {
      if (get().toast === msg) set({ toast: null });
    }, 2800);
  },

  saveCustomMap: (map) => {
    const existing = get().customMaps.filter((m) => m.id !== map.id);
    const next = [map, ...existing];
    saveJson(APP_CONFIG.storageKeys.customMaps, next);
    set({ customMaps: next });
    get().showToast(`Saved map "${map.name}"`);
  },

  deleteCustomMap: (mapId) => {
    const next = get().customMaps.filter((m) => m.id !== mapId);
    saveJson(APP_CONFIG.storageKeys.customMaps, next);
    set({ customMaps: next });
  },

  saveReplay: (replay) => {
    const next = [replay, ...get().replays.filter((r) => r.id !== replay.id)].slice(0, 25);
    saveJson(APP_CONFIG.storageKeys.replays, next);
    set({ replays: next });
  },

  importReplay: (replay) => {
    const next = [replay, ...get().replays.filter((r) => r.id !== replay.id)].slice(0, 25);
    saveJson(APP_CONFIG.storageKeys.replays, next);
    set({ replays: next });
    get().showToast(`Imported replay "${replay.title}"`);
  },

  deleteReplay: (id) => {
    const next = get().replays.filter((r) => r.id !== id);
    saveJson(APP_CONFIG.storageKeys.replays, next);
    set({ replays: next });
  },

  setPendingRoomCode: (code) => set({ pendingRoomCode: code }),

  exitToMenu: () => {
    soundEngine.play('click');
    set({
      screen: 'title',
      gameState: null,
      undoStack: [],
      selectedPieceId: null,
      buildSelection: null,
      premoves: [],
      arrows: [],
      paused: false,
      showDiplomacy: false,
      showHelp: false,
      showHistory: false,
      isMultiplayer: false,
      localPlayerId: null,
    });
  },
}));
