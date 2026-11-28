import { GAME_NUMBERS, getColorOption, getDefaultRulesForMode } from './config';
import { areAllied, setRelation } from './diplomacy';
import { getMapById } from './maps';
import type {
  GameConfig,
  GameSetupConfig,
  GameState,
  MapDefinition,
  Piece,
  PieceType,
  Player,
  Tile,
} from './types';

export function createDefaultSetup(mapId = 'duel_island'): GameSetupConfig {
  const mode = 'advanced' as const;
  return {
    mapId,
    mode,
    winCondition: 'last_standing',
    dominationPercent: GAME_NUMBERS.DEFAULT_DOMINATION_PERCENT,
    goldTarget: GAME_NUMBERS.DEFAULT_GOLD_VICTORY,
    turnLimit: GAME_NUMBERS.DEFAULT_TURN_LIMIT,
    turnTimerSec: 0,
    fogOfWar: false,
    startingGold: GAME_NUMBERS.STARTING_GOLD,
    seed: Math.floor(Date.now() % 1000000),
    rules: getDefaultRulesForMode(mode),
    slots: [
      { id: 1, name: 'Player 1', slotType: 'human', aiDifficulty: 'medium', colorId: 'yellow', team: 1 },
      { id: 2, name: 'Crimson Bot', slotType: 'ai', aiDifficulty: 'medium', colorId: 'red', team: 2 },
      { id: 3, name: 'Orange Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'orange', team: 3 },
      { id: 4, name: 'Purple Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'purple', team: 4 },
      { id: 5, name: 'Lime Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'green', team: 5 },
      { id: 6, name: 'Teal Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'teal', team: 6 },
      { id: 7, name: 'Cobalt Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'blue', team: 7 },
      { id: 8, name: 'Chestnut Bot', slotType: 'closed', aiDifficulty: 'medium', colorId: 'brown', team: 8 },
    ],
  };
}

export function createGameState(setup: GameSetupConfig, customMaps: MapDefinition[] = []): GameState {
  const map = getMapById(setup.mapId, customMaps);
  const width = map.width;
  const height = map.height;

  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => ({
      x,
      y,
      terrain: map.tiles[y]?.[x] ?? 'water',
      owner: null,
      building: null,
      webOwner: null,
      poisonTurns: 0,
    }))
  );

  // Place neutral buildings if any
  for (const nb of map.neutralBuildings) {
    if (tiles[nb.y]?.[nb.x]?.terrain === 'land') {
      tiles[nb.y][nb.x].building = { type: nb.type, owner: 0 };
    }
  }

  const activeSlots = setup.slots.filter((s) => s.slotType !== 'closed');
  const players: Player[] = [];
  const pieces: Piece[] = [];
  let nextId = 1;

  for (let idx = 0; idx < activeSlots.length; idx++) {
    const slot = activeSlots[idx];
    const spawn =
      map.spawns.find((s) => s.playerSlot === slot.id) ??
      map.spawns[idx % Math.max(1, map.spawns.length)] ?? {
        playerSlot: slot.id,
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
      };

    const sx = Math.max(0, Math.min(width - 1, spawn.x));
    const sy = Math.max(0, Math.min(height - 1, spawn.y));
    tiles[sy][sx].terrain = 'land';

    const player: Player = {
      id: slot.id,
      name: slot.name,
      colorId: slot.colorId,
      team: slot.team,
      slotType: slot.slotType,
      aiDifficulty: slot.aiDifficulty,
      gold: setup.startingGold,
      totalGoldEarned: setup.startingGold,
      piecesCaptured: 0,
      alive: true,
      capitalLost: false,
      startX: sx,
      startY: sy,
      pendingPortalA: null,
    };
    players.push(player);

    // Claim 3x3 land blob around spawn
    const ownedSpots: { x: number; y: number }[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
          if (tiles[ty][tx].terrain === 'land') {
            tiles[ty][tx].owner = player.id;
            if (!(tx === sx && ty === sy)) {
              ownedSpots.push({ x: tx, y: ty });
            }
          }
        }
      }
    }

    // Ensure at least 4 adjacent land tiles exist for starting army
    if (ownedSpots.length < 4) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (ownedSpots.length >= 4) break;
        const tx = sx + dx;
        const ty = sy + dy;
        if (tx >= 0 && tx < width && ty >= 0 && ty < height && tiles[ty][tx].terrain !== 'land') {
          tiles[ty][tx].terrain = 'land';
          tiles[ty][tx].owner = player.id;
          ownedSpots.push({ x: tx, y: ty });
        }
      }
    }

    // Capital on spawn
    tiles[sy][sx].building = { type: 'capital', owner: player.id };

    // Starting army: 1 Rook, 1 Knight, 1 Bishop, 1 Soldier
    const startingArmy: PieceType[] = ['rook', 'knight', 'bishop', 'soldier'];
    for (let a = 0; a < startingArmy.length; a++) {
      const spot = ownedSpots[a] ?? { x: sx, y: sy };
      pieces.push({
        id: `p_${nextId++}`,
        type: startingArmy[a],
        owner: player.id,
        x: spot.x,
        y: spot.y,
        hasMoved: false,
        cargo: null,
      });
    }
  }

  // Place neutral pieces from map (avoiding player starting pieces)
  for (const np of map.neutralPieces) {
    if (
      np.x >= 0 &&
      np.x < width &&
      np.y >= 0 &&
      np.y < height &&
      tiles[np.y][np.x].terrain === 'land' &&
      !pieces.some((p) => p.x === np.x && p.y === np.y) &&
      !tiles[np.y][np.x].building
    ) {
      pieces.push({
        id: `p_${nextId++}`,
        type: np.type,
        owner: 0,
        x: np.x,
        y: np.y,
        hasMoved: false,
        cargo: null,
      });
    }
  }

  const config: GameConfig = {
    mode: setup.mode,
    winCondition: setup.winCondition,
    dominationPercent: setup.dominationPercent,
    goldTarget: setup.goldTarget,
    turnLimit: setup.turnLimit,
    turnTimerSec: setup.turnTimerSec,
    fogOfWar: setup.fogOfWar,
    startingGold: setup.startingGold,
    seed: setup.seed,
    rules: structuredClone(setup.rules),
  };

  const state: GameState = {
    id: `game_${setup.seed}_${Date.now()}`,
    mapId: map.id,
    mapName: map.name,
    theme: map.theme,
    width,
    height,
    tiles,
    pieces,
    players,
    currentTurnIndex: 0,
    round: 1,
    turnStep: 0,
    config,
    diplomacy: {},
    pendingOffers: [],
    logs: [
      {
        id: `log_${nextId++}`,
        round: 1,
        playerId: players[0]?.id ?? 1,
        text: `Match started on ${map.name} (${setup.mode.toUpperCase()} mode).`,
        kind: 'system',
      },
    ],
    historyStats: [],
    actionLog: [],
    winnerPlayerIds: null,
    winnerTeam: null,
    winReason: null,
    lastEvents: [],
    rngState: setup.seed >>> 0,
    nextEntityId: nextId,
  };

  // Initialize default diplomacy (allies on same team, war otherwise)
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      if (a.team > 0 && a.team === b.team) {
        setRelation(state, a.id, b.id, 'alliance', 0);
      } else {
        setRelation(state, a.id, b.id, 'war', 0);
      }
    }
  }

  // Record initial territory snapshot
  recordStatSnapshot(state);

  // Give player 1 initial turn income? Starting gold is already set; income triggers at start of each player's turn after round 1 or on round 1?
  // Rules: "Turn structure: Income phase: gain gold = ...". Giving Round 1 income right at turn 1 keeps "+income" consistent with HUD!
  // Let's keep startingGold as the starting purse on Round 1 Turn 1, and trigger income phase at the beginning of each player's turn starting when turn passes!
  // Wait: let's check trailer frame 00:29: Player 1 has $21 (+21). Either way, let's compute income cleanly via computePlayerIncome!
  void getColorOption;
  return state;
}

export function computePlayerIncome(state: GameState, playerId: number): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) return 0;

  let farms = 0;
  let ownedTiles = 0;
  let hasCap = false;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.terrain === 'land' && tile.owner === playerId) {
        ownedTiles++;
      }
      if (tile.building && tile.building.owner === playerId) {
        if (tile.building.type === 'farm') farms++;
        if (tile.building.type === 'capital') hasCap = true;
      }
    }
  }

  const rules = state.config.rules;
  const tileBonus = rules.tilesPerGold > 0 ? Math.floor(ownedTiles / rules.tilesPerGold) : 0;
  return farms * rules.farmIncome + tileBonus + (hasCap ? rules.capitalIncome : 0);
}

export function recordStatSnapshot(state: GameState): void {
  const territories: Record<number, number> = {};
  const gold: Record<number, number> = {};
  for (const p of state.players) {
    territories[p.id] = 0;
    gold[p.id] = p.gold;
  }
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const owner = state.tiles[y][x].owner;
      if (owner !== null && territories[owner] !== undefined) {
        territories[owner]++;
      }
    }
  }
  state.historyStats.push({
    round: state.round,
    territories,
    gold,
  });
}

export function computeVisibleTiles(state: GameState, viewerPlayerId: number): boolean[][] {
  const visible = Array.from({ length: state.height }, () =>
    Array.from({ length: state.width }, () => !state.config.fogOfWar)
  );
  if (!state.config.fogOfWar) return visible;

  const radius = GAME_NUMBERS.FOG_RADIUS;
  const markRadius = (cx: number, cy: number) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < state.width && ny < state.height) {
          visible[ny][nx] = true;
        }
      }
    }
  };

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const owner = state.tiles[y][x].owner;
      if (owner !== null && areAllied(state, viewerPlayerId, owner)) {
        markRadius(x, y);
      }
    }
  }

  for (const piece of state.pieces) {
    if (piece.owner > 0 && areAllied(state, viewerPlayerId, piece.owner)) {
      markRadius(piece.x, piece.y);
    }
  }

  return visible;
}
