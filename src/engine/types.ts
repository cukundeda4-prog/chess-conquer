export type TerrainType = 'void' | 'water' | 'land';

export type BuildingType = 'capital' | 'farm' | 'dock' | 'bridge' | 'portal';

export type PieceType =
  | 'soldier'
  | 'knight'
  | 'bishop'
  | 'rook'
  | 'queen'
  | 'boat'
  | 'builder'
  | 'dragon'
  | 'nuke'
  | 'portal'
  | 'spider'
  | 'snake'
  | 'airplane'
  | 'catapult';

export type MapTheme = 'ocean' | 'space' | 'desert';

export type GameMode = 'classic' | 'advanced' | 'chaos' | 'sandbox';

export type WinConditionType = 'last_standing' | 'domination' | 'gold' | 'turn_limit';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type SlotType = 'human' | 'ai' | 'closed';

export type TreatyStatus = 'war' | 'neutral' | 'peace' | 'alliance';

export interface PlayerColorOption {
  id: string;
  name: string;
  light: string;
  dark: string;
  piece: string;
  ui: string;
  pattern: 'dots' | 'stripes' | 'hatch' | 'cross' | 'waves' | 'grid' | 'chevrons' | 'rings';
}

export interface Building {
  type: BuildingType;
  owner: number;
  portalPairId?: string;
  portalLabel?: 'A' | 'B';
  linkedX?: number;
  linkedY?: number;
}

export interface Piece {
  id: string;
  type: PieceType;
  owner: number; // 0 = neutral, 1..8 = player id
  x: number;
  y: number;
  hasMoved: boolean;
  cargo: Piece | null; // for boat carrying 1 land piece
  dragonCopiedType?: PieceType; // for dragon
  nukeArmed?: boolean;
  nukeTurnsLeft?: number;
  catapultReload?: number; // >0 means reloading
}

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  owner: number | null; // null = neutral
  building: Building | null;
  webOwner: number | null;
  poisonTurns: number; // >0 means impassable
}

export interface Player {
  id: number;
  name: string;
  colorId: string;
  team: number;
  slotType: SlotType;
  aiDifficulty: AiDifficulty;
  gold: number;
  totalGoldEarned: number;
  piecesCaptured: number;
  alive: boolean;
  capitalLost: boolean;
  startX: number;
  startY: number;
  pendingPortalA?: { x: number; y: number } | null;
}

export interface DiplomacyRelation {
  status: TreatyStatus;
  peaceTurnsLeft: number;
}

export interface DiplomacyOffer {
  id: string;
  fromPlayerId: number;
  toPlayerId: number;
  giveType: 'none' | 'peace' | 'alliance' | 'gold';
  giveGold: number;
  givePeaceTurns: number;
  receiveType: 'none' | 'peace' | 'alliance' | 'gold';
  receiveGold: number;
  receivePeaceTurns: number;
}

export interface TurnStatPoint {
  round: number;
  territories: Record<number, number>;
  gold: Record<number, number>;
}

export interface RulesOverrides {
  farmCost: number;
  farmIncome: number;
  dockCost: number;
  bridgeCost: number;
  portalCost: number;
  capitalRebuildCost: number;
  capitalIncome: number;
  tilesPerGold: number;
  neutralBounty: number;
  nukeHalfCost: boolean;
  chaosSpawns: boolean;
  enabledUnits: Record<PieceType, boolean>;
}

export interface GameConfig {
  mode: GameMode;
  winCondition: WinConditionType;
  dominationPercent: number;
  goldTarget: number;
  turnLimit: number;
  turnTimerSec: number; // 0 = off
  fogOfWar: boolean;
  startingGold: number;
  seed: number;
  rules: RulesOverrides;
}

export interface LogEntry {
  id: string;
  round: number;
  playerId: number;
  text: string;
  kind: 'move' | 'capture' | 'build' | 'spawn' | 'diplomacy' | 'nuke' | 'system';
}

export interface VisualEvent {
  id: string;
  kind: 'move' | 'capture' | 'claim' | 'gold' | 'nuke' | 'portal' | 'build' | 'poison';
  fromX?: number;
  fromY?: number;
  toX: number;
  toY: number;
  color?: string;
  text?: string;
  pieceType?: PieceType;
}

export interface GameState {
  id: string;
  mapId: string;
  mapName: string;
  theme: MapTheme;
  width: number;
  height: number;
  tiles: Tile[][];
  pieces: Piece[];
  players: Player[];
  currentTurnIndex: number; // index into players array
  round: number;
  turnStep: number; // total turns elapsed
  config: GameConfig;
  diplomacy: Record<string, DiplomacyRelation>; // key `${min(a,b)}-${max(a,b)}`
  pendingOffers: DiplomacyOffer[];
  logs: LogEntry[];
  historyStats: TurnStatPoint[];
  actionLog: GameAction[]; // deterministic replay log
  winnerPlayerIds: number[] | null;
  winnerTeam: number | null;
  winReason: string | null;
  lastEvents: VisualEvent[];
  rngState: number;
  nextEntityId: number;
}

export interface LegalMove {
  x: number;
  y: number;
  kind: 'move' | 'capture' | 'teleport' | 'embark' | 'disembark' | 'ranged_fire';
  viaPortal?: { x: number; y: number };
}

export type GameAction =
  | { type: 'MOVE_PIECE'; playerId: number; pieceId: string; toX: number; toY: number }
  | { type: 'SPAWN_UNIT'; playerId: number; unitType: PieceType; x: number; y: number }
  | { type: 'BUILD_STRUCTURE'; playerId: number; buildingType: BuildingType; x: number; y: number; builderId?: string }
  | { type: 'REBUILD_CAPITAL'; playerId: number; x: number; y: number }
  | { type: 'ARM_NUKE'; playerId: number; pieceId: string }
  | { type: 'SEND_DIPLOMACY_OFFER'; playerId: number; offer: Omit<DiplomacyOffer, 'id'> }
  | { type: 'RESPOND_DIPLOMACY_OFFER'; playerId: number; offerId: string; accept: boolean }
  | { type: 'DECLARE_WAR'; playerId: number; targetPlayerId: number }
  | { type: 'END_TURN'; playerId: number };

export interface MapPlayerSpawn {
  playerSlot: number; // 1..8
  x: number;
  y: number;
}

export interface MapDefinition {
  id: string;
  name: string;
  description: string;
  theme: MapTheme;
  width: number;
  height: number;
  isBuiltin?: boolean;
  tiles: TerrainType[][];
  spawns: MapPlayerSpawn[];
  neutralPieces: { type: PieceType; x: number; y: number }[];
  neutralBuildings: { type: BuildingType; x: number; y: number }[];
}

export interface PlayerSlotConfig {
  id: number;
  name: string;
  slotType: SlotType;
  aiDifficulty: AiDifficulty;
  colorId: string;
  team: number;
}

export interface GameSetupConfig {
  mapId: string;
  mode: GameMode;
  winCondition: WinConditionType;
  dominationPercent: number;
  goldTarget: number;
  turnLimit: number;
  turnTimerSec: number;
  fogOfWar: boolean;
  startingGold: number;
  seed: number;
  slots: PlayerSlotConfig[];
  rules: RulesOverrides;
}

export interface ReplayData {
  id: string;
  title: string;
  createdAt: number;
  map: MapDefinition;
  setup: GameSetupConfig;
  actions: GameAction[];
  winnerLabel: string;
  rounds: number;
}

export interface UserSettings {
  muted: boolean;
  volume: number;
  colorblindPatterns: boolean;
  showCoordinates: boolean;
  animationSpeed: 'slow' | 'normal' | 'fast';
  language: 'EN';
}
