import type { GameMode, PieceType, PlayerColorOption, RulesOverrides } from './types';

export interface UnitDefinition {
  type: PieceType;
  name: string;
  cost: number;
  shortDesc: string;
  fullDesc: string;
  classicAllowed: boolean;
  hotkey: string;
}

export const UNIT_DEFINITIONS: Record<PieceType, UnitDefinition> = {
  soldier: {
    type: 'soldier',
    name: 'Soldier',
    cost: 2,
    shortDesc: '1-step land · diagonal capture · promotes',
    fullDesc: 'Moves 1 tile orthogonally onto empty land, captures 1 tile diagonally. Promotes to Queen upon reaching an enemy Capital row or tile.',
    classicAllowed: true,
    hotkey: '1',
  },
  knight: {
    type: 'knight',
    name: 'Knight',
    cost: 4,
    shortDesc: 'L-jump · ignores blockers',
    fullDesc: 'Jumps in a 2×1 L-shape over water, pieces, and webs.',
    classicAllowed: true,
    hotkey: '2',
  },
  bishop: {
    type: 'bishop',
    name: 'Bishop',
    cost: 4,
    shortDesc: 'Diagonal slide',
    fullDesc: 'Slides diagonally across land, claiming neutral tiles along its path.',
    classicAllowed: true,
    hotkey: '3',
  },
  rook: {
    type: 'rook',
    name: 'Rook',
    cost: 5,
    shortDesc: 'Orthogonal slide',
    fullDesc: 'Slides horizontally or vertically across land, claiming neutral tiles along its path.',
    classicAllowed: true,
    hotkey: '4',
  },
  queen: {
    type: 'queen',
    name: 'Queen',
    cost: 9,
    shortDesc: '8-way slide',
    fullDesc: 'Slides in any straight or diagonal line across land.',
    classicAllowed: true,
    hotkey: '5',
  },
  builder: {
    type: 'builder',
    name: 'Builder',
    cost: 3,
    shortDesc: 'Builds Farms/Docks/Bridges at 50% off',
    fullDesc: 'Moves 1 tile in any direction and constructs adjacent Farms, Docks, or Bridges for half the gold cost.',
    classicAllowed: true,
    hotkey: '6',
  },
  boat: {
    type: 'boat',
    name: 'Boat',
    cost: 3,
    shortDesc: 'Water up to 3 · carries 1 land unit',
    fullDesc: 'Spawns next to a Dock. Moves up to 3 water tiles and carries 1 land piece across oceans.',
    classicAllowed: true,
    hotkey: '7',
  },
  dragon: {
    type: 'dragon',
    name: 'Dragon',
    cost: 12,
    shortDesc: 'Copies captured piece movement',
    fullDesc: 'Starts with Knight movement and permanently adopts the movement pattern of the last enemy piece it captured.',
    classicAllowed: false,
    hotkey: '8',
  },
  nuke: {
    type: 'nuke',
    name: 'Nuke',
    cost: 10,
    shortDesc: 'Arm to detonate 3×3 after 1 round',
    fullDesc: 'Moves 1 tile. Arm it to trigger a countdown; after 1 full round it obliterates all pieces and buildings in a 3×3 blast.',
    classicAllowed: false,
    hotkey: '9',
  },
  portal: {
    type: 'portal',
    name: 'Portal',
    cost: 8,
    shortDesc: 'Places linked A & B teleport tiles',
    fullDesc: 'Places Portal A and Portal B on owned land tiles. Friendly pieces moving onto one portal can teleport to the other.',
    classicAllowed: false,
    hotkey: '0',
  },
  spider: {
    type: 'spider',
    name: 'Spider',
    cost: 5,
    shortDesc: '1–2 steps · spins slowing webs',
    fullDesc: 'Moves 1–2 tiles in any direction on land and leaves webs that block enemy sliding pieces from passing through.',
    classicAllowed: false,
    hotkey: 'Q',
  },
  snake: {
    type: 'snake',
    name: 'Snake',
    cost: 4,
    shortDesc: '1 step · poisons captured tiles',
    fullDesc: 'Moves 1 tile in any direction. Capturing an enemy poisons that tile for 2 rounds, making it impassable.',
    classicAllowed: false,
    hotkey: 'W',
  },
  airplane: {
    type: 'airplane',
    name: 'Airplane',
    cost: 8,
    shortDesc: 'Flies up to 4 over water & units',
    fullDesc: 'Flies up to 4 tiles in 8 directions over water and pieces, capturing only on its landing tile.',
    classicAllowed: false,
    hotkey: 'E',
  },
  catapult: {
    type: 'catapult',
    name: 'Catapult',
    cost: 6,
    shortDesc: 'Fires 3 tiles away · 1-turn reload',
    fullDesc: 'Moves 1 tile or bombards an enemy/neutral target exactly 3 tiles away without moving. Reloads for 1 turn after firing.',
    classicAllowed: false,
    hotkey: 'R',
  },
};

export const UNIT_ORDER: PieceType[] = [
  'soldier',
  'knight',
  'bishop',
  'rook',
  'queen',
  'builder',
  'boat',
  'spider',
  'snake',
  'catapult',
  'airplane',
  'portal',
  'nuke',
  'dragon',
];

export const GAME_NUMBERS = {
  FARM_COST: 4,
  FARM_INCOME: 3,
  DOCK_COST: 5,
  BRIDGE_COST: 4,
  PORTAL_COST: 8,
  CAPITAL_REBUILD_COST: 16,
  CAPITAL_INCOME: 4,
  TILES_PER_GOLD: 4,
  NEUTRAL_BOUNTY: 2,
  STARTING_GOLD: 10,
  CHAOS_STARTING_GOLD: 18,
  NUKE_ROUNDS_FUSE: 1,
  POISON_ROUNDS: 2,
  FOG_RADIUS: 2,
  DEFAULT_DOMINATION_PERCENT: 60,
  DEFAULT_GOLD_VICTORY: 120,
  DEFAULT_TURN_LIMIT: 50,
  MIN_PEACE_TURNS: 5,
  PEACE_COST_TURNS: 5,
};

export const PLAYER_COLORS: PlayerColorOption[] = [
  { id: 'yellow', name: 'Gold', light: '#FFE066', dark: '#FCC419', piece: '#FFE066', ui: '#FFD43B', pattern: 'dots' },
  { id: 'red', name: 'Crimson', light: '#FF6B6B', dark: '#E04848', piece: '#FF595E', ui: '#FF595E', pattern: 'stripes' },
  { id: 'orange', name: 'Tangerine', light: '#FFA94D', dark: '#E87E1E', piece: '#FF922B', ui: '#FF922B', pattern: 'hatch' },
  { id: 'purple', name: 'Royal', light: '#C06CF5', dark: '#9B3FD6', piece: '#B14AED', ui: '#B14AED', pattern: 'cross' },
  { id: 'green', name: 'Lime', light: '#99E85B', dark: '#73C933', piece: '#8CE94C', ui: '#8CE94C', pattern: 'waves' },
  { id: 'teal', name: 'Teal', light: '#38D9A9', dark: '#17B385', piece: '#20C997', ui: '#20C997', pattern: 'grid' },
  { id: 'blue', name: 'Cobalt', light: '#4DABF7', dark: '#2382D6', piece: '#339AF0', ui: '#339AF0', pattern: 'chevrons' },
  { id: 'brown', name: 'Chestnut', light: '#B07B56', dark: '#8A5835', piece: '#A06845', ui: '#A06845', pattern: 'rings' },
];

export const NEUTRAL_COLORS = {
  light: '#9BA1A8',
  dark: '#828890',
  piece: '#A6ACB3',
};

export const THEME_COLORS = {
  ocean: {
    waterLight: '#6CC0E5',
    waterDark: '#59ADD4',
    voidBg: '#2C7296',
  },
  space: {
    waterLight: '#171C36',
    waterDark: '#10142A',
    voidBg: '#06070F',
  },
  desert: {
    waterLight: '#E9CFA0',
    waterDark: '#DEC08D',
    voidBg: '#B8945F',
  },
};

export function getColorOption(colorId: string): PlayerColorOption {
  return PLAYER_COLORS.find((c) => c.id === colorId) ?? PLAYER_COLORS[0];
}

export function getDefaultRulesForMode(mode: GameMode): RulesOverrides {
  const enabledUnits = {} as Record<PieceType, boolean>;
  for (const type of UNIT_ORDER) {
    enabledUnits[type] = mode === 'classic' ? UNIT_DEFINITIONS[type].classicAllowed : true;
  }

  if (mode === 'chaos') {
    return {
      farmCost: GAME_NUMBERS.FARM_COST,
      farmIncome: GAME_NUMBERS.FARM_INCOME + 2,
      dockCost: GAME_NUMBERS.DOCK_COST,
      bridgeCost: GAME_NUMBERS.BRIDGE_COST,
      portalCost: GAME_NUMBERS.PORTAL_COST,
      capitalRebuildCost: GAME_NUMBERS.CAPITAL_REBUILD_COST,
      capitalIncome: GAME_NUMBERS.CAPITAL_INCOME + 3,
      tilesPerGold: 3,
      neutralBounty: GAME_NUMBERS.NEUTRAL_BOUNTY + 1,
      nukeHalfCost: true,
      chaosSpawns: true,
      enabledUnits,
    };
  }

  return {
    farmCost: GAME_NUMBERS.FARM_COST,
    farmIncome: GAME_NUMBERS.FARM_INCOME,
    dockCost: GAME_NUMBERS.DOCK_COST,
    bridgeCost: GAME_NUMBERS.BRIDGE_COST,
    portalCost: GAME_NUMBERS.PORTAL_COST,
    capitalRebuildCost: GAME_NUMBERS.CAPITAL_REBUILD_COST,
    capitalIncome: GAME_NUMBERS.CAPITAL_INCOME,
    tilesPerGold: GAME_NUMBERS.TILES_PER_GOLD,
    neutralBounty: GAME_NUMBERS.NEUTRAL_BOUNTY,
    nukeHalfCost: false,
    chaosSpawns: false,
    enabledUnits,
  };
}
