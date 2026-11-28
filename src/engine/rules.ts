import { GAME_NUMBERS, getColorOption, UNIT_DEFINITIONS } from './config';
import { canCapturePlayer, getRelation, setRelation, tickDiplomacyRound } from './diplomacy';
import { getLegalMovesForPiece, getPieceAt, isWalkableForLand } from './pieces';
import { nextRng } from './rng';
import { computePlayerIncome, recordStatSnapshot } from './state';
import type {
  BuildingType,
  GameAction,
  GameState,
  Piece,
  PieceType,
  Player,
} from './types';
import { checkCapitalEliminationAfterCapture, countFarms, evaluateWinConditions, hasCapital } from './win';

export function getActivePlayer(state: GameState): Player {
  return state.players[state.currentTurnIndex] ?? state.players[0];
}

export function getUnitCost(state: GameState, unitType: PieceType): number {
  const base =
    unitType === 'portal' ? state.config.rules.portalCost : UNIT_DEFINITIONS[unitType].cost;
  if (unitType === 'nuke' && state.config.rules.nukeHalfCost) {
    return Math.max(1, Math.floor(base / 2));
  }
  return base;
}

export function getBuildingCost(
  state: GameState,
  buildingType: BuildingType,
  isBuilderDiscount = false
): number {
  const rules = state.config.rules;
  let base = 0;
  switch (buildingType) {
    case 'farm':
      base = rules.farmCost;
      break;
    case 'dock':
      base = rules.dockCost;
      break;
    case 'bridge':
      base = rules.bridgeCost;
      break;
    case 'portal':
      base = rules.portalCost;
      break;
    case 'capital':
      base = rules.capitalRebuildCost;
      break;
  }
  if (isBuilderDiscount && (buildingType === 'farm' || buildingType === 'dock' || buildingType === 'bridge')) {
    return Math.max(1, Math.floor(base / 2));
  }
  return base;
}

export function getSpawnTilesForUnit(
  state: GameState,
  playerId: number,
  unitType: PieceType
): { x: number; y: number }[] {
  if (!state.config.rules.enabledUnits[unitType]) return [];
  if (unitType === 'portal') {
    return getBuildTiles(state, playerId, 'portal');
  }

  const coords: { x: number; y: number }[] = [];
  const seen = new Set<string>();

  if (unitType === 'boat') {
    // Empty water tile adjacent (8-way) to an owned dock
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const b = state.tiles[y][x].building;
        if (b && b.type === 'dock' && b.owner === playerId) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
              const key = `${nx},${ny}`;
              if (seen.has(key)) continue;
              const tile = state.tiles[ny][nx];
              if (tile.terrain === 'water' && !tile.building && tile.poisonTurns === 0 && !getPieceAt(state, nx, ny)) {
                seen.add(key);
                coords.push({ x: nx, y: ny });
              }
            }
          }
        }
      }
    }
    return coords;
  }

  // Land unit: owned empty land tile on or adjacent (8-way) to player's Capital
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const b = state.tiles[y][x].building;
      if (b && b.type === 'capital' && b.owner === playerId) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
            const key = `${nx},${ny}`;
            if (seen.has(key)) continue;
            const tile = state.tiles[ny][nx];
            if (
              tile.terrain === 'land' &&
              tile.owner === playerId &&
              tile.poisonTurns === 0 &&
              !getPieceAt(state, nx, ny)
            ) {
              seen.add(key);
              coords.push({ x: nx, y: ny });
            }
          }
        }
      }
    }
  }
  return coords;
}

export function getBuildTiles(
  state: GameState,
  playerId: number,
  buildingType: BuildingType,
  builderId?: string
): { x: number; y: number }[] {
  const coords: { x: number; y: number }[] = [];
  const builder = builderId ? state.pieces.find((p) => p.id === builderId && p.owner === playerId && p.type === 'builder' && !p.hasMoved) : undefined;
  if (builderId && !builder) return coords;

  const checkTile = (x: number, y: number) => {
    const tile = state.tiles[y]?.[x];
    if (!tile || tile.poisonTurns > 0) return false;
    if (buildingType === 'farm') {
      return tile.terrain === 'land' && tile.owner === playerId && !tile.building;
    }
    if (buildingType === 'dock') {
      if (tile.terrain !== 'land' || tile.owner !== playerId || tile.building) return false;
      // Adjacent (orthogonal) to at least one water tile
      return [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => state.tiles[y + dy]?.[x + dx]?.terrain === 'water');
    }
    if (buildingType === 'bridge') {
      if (tile.terrain !== 'water' || tile.building || getPieceAt(state, x, y)) return false;
      return [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => {
        const adj = state.tiles[y + dy]?.[x + dx];
        if (!adj) return false;
        return (
          (adj.terrain === 'land' && adj.owner === playerId) ||
          (adj.terrain === 'water' && adj.building?.type === 'bridge' && adj.building.owner === playerId)
        );
      });
    }
    if (buildingType === 'portal') {
      if (!state.config.rules.enabledUnits.portal) return false;
      return tile.terrain === 'land' && tile.owner === playerId && !tile.building;
    }
    if (buildingType === 'capital') {
      return tile.terrain === 'land' && tile.owner === playerId && !tile.building && !getPieceAt(state, x, y);
    }
    return false;
  };

  if (builder) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = builder.x + dx;
        const ny = builder.y + dy;
        if (checkTile(nx, ny)) coords.push({ x: nx, y: ny });
      }
    }
    return coords;
  }

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (checkTile(x, y)) coords.push({ x, y });
    }
  }
  return coords;
}

export function getLegalActions(state: GameState, playerId: number): GameAction[] {
  if (state.winnerPlayerIds !== null) return [];
  const active = getActivePlayer(state);
  if (!active || active.id !== playerId || !active.alive) return [];

  const actions: GameAction[] = [];

  // Respond to pending offers
  for (const offer of state.pendingOffers) {
    if (offer.toPlayerId === playerId) {
      actions.push({ type: 'RESPOND_DIPLOMACY_OFFER', playerId, offerId: offer.id, accept: true });
      actions.push({ type: 'RESPOND_DIPLOMACY_OFFER', playerId, offerId: offer.id, accept: false });
    }
  }

  // Piece moves & arm nuke
  for (const piece of state.pieces) {
    if (piece.owner !== playerId) continue;
    if (!piece.hasMoved) {
      const moves = getLegalMovesForPiece(state, piece);
      for (const m of moves) {
        actions.push({ type: 'MOVE_PIECE', playerId, pieceId: piece.id, toX: m.x, toY: m.y });
      }
    }
    if (piece.type === 'nuke' && !piece.nukeArmed) {
      actions.push({ type: 'ARM_NUKE', playerId, pieceId: piece.id });
    }
    if (piece.type === 'builder' && !piece.hasMoved) {
      for (const bType of ['farm', 'dock', 'bridge'] as BuildingType[]) {
        const cost = getBuildingCost(state, bType, true);
        if (active.gold >= cost) {
          const tiles = getBuildTiles(state, playerId, bType, piece.id);
          for (const t of tiles) {
            actions.push({ type: 'BUILD_STRUCTURE', playerId, buildingType: bType, x: t.x, y: t.y, builderId: piece.id });
          }
        }
      }
    }
  }

  // Rebuild capital if lost
  if (active.capitalLost && !hasCapital(state, playerId)) {
    const cost = getBuildingCost(state, 'capital');
    if (active.gold >= cost && countFarms(state, playerId) >= 1) {
      for (const t of getBuildTiles(state, playerId, 'capital')) {
        actions.push({ type: 'REBUILD_CAPITAL', playerId, x: t.x, y: t.y });
      }
    }
  }

  // Build farm, dock, portal
  for (const bType of ['farm', 'dock', 'bridge', 'portal'] as BuildingType[]) {
    const isFreeSecondPortal = bType === 'portal' && Boolean(active.pendingPortalA);
    const cost = isFreeSecondPortal ? 0 : getBuildingCost(state, bType);
    if (active.gold >= cost) {
      for (const t of getBuildTiles(state, playerId, bType)) {
        actions.push({ type: 'BUILD_STRUCTURE', playerId, buildingType: bType, x: t.x, y: t.y });
      }
    }
  }

  // Spawn units
  for (const unitType of Object.keys(UNIT_DEFINITIONS) as PieceType[]) {
    if (unitType === 'portal') continue;
    if (!state.config.rules.enabledUnits[unitType]) continue;
    const cost = getUnitCost(state, unitType);
    if (active.gold >= cost) {
      for (const t of getSpawnTilesForUnit(state, playerId, unitType)) {
        actions.push({ type: 'SPAWN_UNIT', playerId, unitType, x: t.x, y: t.y });
      }
    }
  }

  actions.push({ type: 'END_TURN', playerId });
  return actions;
}

function claimTile(state: GameState, x: number, y: number, newOwner: number): void {
  const tile = state.tiles[y]?.[x];
  if (!tile || tile.terrain !== 'land') return;
  if (tile.owner === newOwner) return;

  const prevOwner = tile.owner;
  const color = getColorOption(state.players.find((p) => p.id === newOwner)?.colorId ?? 'yellow');

  // If tile had a portal, clean up link
  if (tile.building && tile.building.owner !== newOwner) {
    if (tile.building.type === 'capital') {
      const victimId = tile.building.owner;
      tile.building = null;
      tile.owner = newOwner;
      state.lastEvents.push({
        id: `ev_${state.nextEntityId++}`,
        kind: 'claim',
        toX: x,
        toY: y,
        color: color.ui,
      });
      if (victimId > 0) {
        checkCapitalEliminationAfterCapture(state, victimId);
      }
      return;
    }
    if (tile.building.type === 'portal') {
      unlinkPortalAt(state, x, y);
      tile.building = null;
    } else {
      // Captured farm/dock transfers ownership!
      tile.building.owner = newOwner;
    }
  }

  tile.owner = newOwner;
  if (tile.webOwner !== null && tile.webOwner !== newOwner) {
    tile.webOwner = null;
  }

  state.lastEvents.push({
    id: `ev_${state.nextEntityId++}`,
    kind: 'claim',
    toX: x,
    toY: y,
    color: color.ui,
  });
  void prevOwner;
}

function unlinkPortalAt(state: GameState, x: number, y: number): void {
  const tile = state.tiles[y]?.[x];
  if (!tile?.building || tile.building.type !== 'portal') return;
  const lx = tile.building.linkedX;
  const ly = tile.building.linkedY;
  if (lx !== undefined && ly !== undefined) {
    const partner = state.tiles[ly]?.[lx];
    if (partner?.building?.type === 'portal') {
      partner.building.linkedX = undefined;
      partner.building.linkedY = undefined;
    }
  }
  for (const p of state.players) {
    if (p.pendingPortalA && p.pendingPortalA.x === x && p.pendingPortalA.y === y) {
      p.pendingPortalA = null;
    }
  }
}

function destroyBuildingAt(state: GameState, x: number, y: number): void {
  const tile = state.tiles[y]?.[x];
  if (!tile?.building) return;
  const b = tile.building;
  if (b.type === 'portal') {
    unlinkPortalAt(state, x, y);
  }
  tile.building = null;
  if (b.type === 'capital' && b.owner > 0) {
    checkCapitalEliminationAfterCapture(state, b.owner);
  }
}

function removePieceById(state: GameState, pieceId: string): void {
  const idx = state.pieces.findIndex((p) => p.id === pieceId);
  if (idx !== -1) state.pieces.splice(idx, 1);
}

function detonateNuke(state: GameState, nuke: Piece): void {
  const cx = nuke.x;
  const cy = nuke.y;
  const owner = state.players.find((p) => p.id === nuke.owner);

  state.logs.push({
    id: `log_${state.nextEntityId++}`,
    round: state.round,
    playerId: nuke.owner,
    text: `${owner?.name ?? 'A'} Nuke detonated at (${cx}, ${cy})!`,
    kind: 'nuke',
  });

  state.lastEvents.push({
    id: `ev_${state.nextEntityId++}`,
    kind: 'nuke',
    toX: cx,
    toY: cy,
    color: '#FF595E',
  });

  // Remove all pieces in 3x3 area
  const victims = state.pieces.filter(
    (p) => Math.abs(p.x - cx) <= 1 && Math.abs(p.y - cy) <= 1
  );
  for (const v of victims) {
    removePieceById(state, v.id);
  }

  // Remove all buildings & webs in 3x3 area
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
      const tile = state.tiles[ny][nx];
      tile.webOwner = null;
      if (tile.building) {
        destroyBuildingAt(state, nx, ny);
      }
    }
  }
}

function checkSoldierPromotion(state: GameState, piece: Piece, wasEnemyCapital: boolean): void {
  if (piece.type !== 'soldier') return;
  const owner = state.players.find((p) => p.id === piece.owner);
  if (!owner) return;

  let reachedEnemyRow = wasEnemyCapital;
  if (!reachedEnemyRow) {
    for (const other of state.players) {
      if (other.id === owner.id || !other.alive) continue;
      if (other.startY !== owner.startY && piece.y === other.startY) {
        reachedEnemyRow = true;
        break;
      }
      if (other.startY === owner.startY && piece.x === other.startX) {
        reachedEnemyRow = true;
        break;
      }
    }
  }

  if (reachedEnemyRow) {
    piece.type = 'queen';
    state.logs.push({
      id: `log_${state.nextEntityId++}`,
      round: state.round,
      playerId: owner.id,
      text: `${owner.name}'s Soldier promoted to Queen!`,
      kind: 'move',
    });
  }
}

function maybeSpawnChaosUnit(state: GameState): void {
  if (!state.config.rules.chaosSpawns) return;
  const neutralTiles: { x: number; y: number }[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.terrain === 'land' && tile.owner === null && !tile.building && tile.poisonTurns === 0 && !getPieceAt(state, x, y)) {
        neutralTiles.push({ x, y });
      }
    }
  }
  if (neutralTiles.length === 0) return;

  const r1 = nextRng(state.rngState);
  state.rngState = r1.nextState;
  const pos = neutralTiles[Math.floor(r1.value * neutralTiles.length)];

  const specials: PieceType[] = ['dragon', 'spider', 'snake', 'airplane', 'catapult', 'queen', 'rook'];
  const r2 = nextRng(state.rngState);
  state.rngState = r2.nextState;
  const unitType = specials[Math.floor(r2.value * specials.length)];

  state.pieces.push({
    id: `p_${state.nextEntityId++}`,
    type: unitType,
    owner: 0,
    x: pos.x,
    y: pos.y,
    hasMoved: false,
    cargo: null,
  });

  state.logs.push({
    id: `log_${state.nextEntityId++}`,
    round: state.round,
    playerId: 0,
    text: `Chaos Spawn: a wild ${UNIT_DEFINITIONS[unitType].name} appeared on neutral land!`,
    kind: 'spawn',
  });
}

function startNextPlayerTurn(state: GameState): void {
  const count = state.players.length;
  if (count === 0) return;

  let nextIdx = state.currentTurnIndex;
  let wrappedRound = false;
  for (let step = 0; step < count; step++) {
    nextIdx = (nextIdx + 1) % count;
    if (nextIdx === 0) wrappedRound = true;
    if (state.players[nextIdx].alive) break;
  }

  state.currentTurnIndex = nextIdx;
  state.turnStep += 1;

  if (wrappedRound) {
    state.round += 1;
    tickDiplomacyRound(state);
    maybeSpawnChaosUnit(state);
    recordStatSnapshot(state);
  }

  // Tick poison tiles down once per full round (or 1 per turn scaled by alive players; easier: decrement on round wrap)
  if (wrappedRound) {
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.tiles[y][x].poisonTurns > 0) {
          state.tiles[y][x].poisonTurns -= 1;
        }
      }
    }
  }

  const nextPlayer = state.players[nextIdx];
  if (!nextPlayer || !nextPlayer.alive) {
    evaluateWinConditions(state);
    return;
  }

  // Refresh movement & catapult reload for nextPlayer
  const armedNukesToDetonate: Piece[] = [];
  for (const piece of state.pieces) {
    if (piece.owner === nextPlayer.id) {
      piece.hasMoved = false;
      if (piece.catapultReload && piece.catapultReload > 0) {
        piece.catapultReload -= 1;
      }
      if (piece.type === 'nuke' && piece.nukeArmed) {
        piece.nukeTurnsLeft = (piece.nukeTurnsLeft ?? 1) - 1;
        if (piece.nukeTurnsLeft <= 0) {
          armedNukesToDetonate.push(piece);
        }
      }
    }
  }

  for (const nuke of armedNukesToDetonate) {
    detonateNuke(state, nuke);
  }

  // Income phase for nextPlayer (if still alive after nuke!)
  if (nextPlayer.alive) {
    const income = computePlayerIncome(state, nextPlayer.id);
    if (income > 0) {
      nextPlayer.gold += income;
      nextPlayer.totalGoldEarned += income;
      const cap = state.tiles.flat().find((t) => t.building?.type === 'capital' && t.building.owner === nextPlayer.id);
      if (cap) {
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'gold',
          toX: cap.x,
          toY: cap.y,
          text: `+${income}g`,
          color: '#FFD43B',
        });
      }
    }
  }

  evaluateWinConditions(state);
}

export function applyAction(prevState: GameState, action: GameAction): { state: GameState; error?: string } {
  if (prevState.winnerPlayerIds !== null) {
    return { state: prevState, error: 'Game is already over.' };
  }

  const active = getActivePlayer(prevState);
  if (!active || active.id !== action.playerId || !active.alive) {
    return { state: prevState, error: 'Not active player turn.' };
  }

  const state = structuredClone(prevState);
  state.lastEvents = [];
  const player = state.players.find((p) => p.id === action.playerId)!;
  const playerColor = getColorOption(player.colorId).ui;

  switch (action.type) {
    case 'MOVE_PIECE': {
      const piece = state.pieces.find((p) => p.id === action.pieceId && p.owner === player.id);
      if (!piece || piece.hasMoved) {
        return { state: prevState, error: 'Piece cannot move.' };
      }
      const legal = getLegalMovesForPiece(state, piece);
      const move = legal.find((m) => m.x === action.toX && m.y === action.toY);
      if (!move) {
        return { state: prevState, error: 'Illegal move.' };
      }

      const fromX = piece.x;
      const fromY = piece.y;
      const targetTile = state.tiles[move.y][move.x];
      const targetPiece = getPieceAt(state, move.x, move.y);

      if (move.kind === 'ranged_fire') {
        piece.hasMoved = true;
        piece.catapultReload = 1;
        if (targetPiece && canCapturePlayer(state, player.id, targetPiece.owner)) {
          if (targetPiece.owner === 0) {
            player.gold += state.config.rules.neutralBounty;
            player.totalGoldEarned += state.config.rules.neutralBounty;
          }
          player.piecesCaptured += 1;
          removePieceById(state, targetPiece.id);
          state.lastEvents.push({
            id: `ev_${state.nextEntityId++}`,
            kind: 'capture',
            fromX,
            fromY,
            toX: move.x,
            toY: move.y,
            color: playerColor,
            pieceType: targetPiece.type,
          });
        }
        if (targetTile.building && targetTile.building.owner !== player.id) {
          destroyBuildingAt(state, move.x, move.y);
        }
        state.logs.push({
          id: `log_${state.nextEntityId++}`,
          round: state.round,
          playerId: player.id,
          text: `${player.name}'s Catapult bombarded (${move.x}, ${move.y}).`,
          kind: 'capture',
        });
        state.actionLog.push(action);
        evaluateWinConditions(state);
        return { state };
      }

      if (move.kind === 'embark' && targetPiece && targetPiece.type === 'boat' && targetPiece.owner === player.id) {
        piece.hasMoved = true;
        piece.x = move.x;
        piece.y = move.y;
        targetPiece.cargo = structuredClone(piece);
        removePieceById(state, piece.id);
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'move',
          fromX,
          fromY,
          toX: move.x,
          toY: move.y,
          pieceType: piece.type,
          color: playerColor,
        });
        state.actionLog.push(action);
        return { state };
      }

      if (move.kind === 'disembark' && piece.type === 'boat' && piece.cargo) {
        const cargo = piece.cargo;
        piece.cargo = null;
        piece.hasMoved = true;
        cargo.x = move.x;
        cargo.y = move.y;
        cargo.hasMoved = true;

        const wasEnemyCap = targetTile.building?.type === 'capital' && targetTile.building.owner !== player.id;
        if (targetPiece) {
          if (targetPiece.owner === 0) {
            player.gold += state.config.rules.neutralBounty;
            player.totalGoldEarned += state.config.rules.neutralBounty;
          }
          player.piecesCaptured += 1;
          removePieceById(state, targetPiece.id);
          state.lastEvents.push({
            id: `ev_${state.nextEntityId++}`,
            kind: 'capture',
            fromX,
            fromY,
            toX: move.x,
            toY: move.y,
            color: playerColor,
            pieceType: targetPiece.type,
          });
        }
        state.pieces.push(cargo);
        claimTile(state, move.x, move.y, player.id);
        checkSoldierPromotion(state, cargo, wasEnemyCap);
        state.actionLog.push(action);
        evaluateWinConditions(state);
        return { state };
      }

      // Sliding neutral territory claim (Rook, Bishop, Queen, Spider, or Dragon copying slider)
      const activePattern =
        piece.type === 'dragon' ? (piece.dragonCopiedType ?? 'knight') : piece.type;
      const isGroundSlider =
        activePattern === 'rook' ||
        activePattern === 'bishop' ||
        activePattern === 'queen' ||
        activePattern === 'spider';

      if (isGroundSlider && move.kind !== 'teleport') {
        const dx = Math.sign(move.x - fromX);
        const dy = Math.sign(move.y - fromY);
        let cx = fromX + dx;
        let cy = fromY + dy;
        while (cx !== move.x || cy !== move.y) {
          const stepTile = state.tiles[cy]?.[cx];
          if (stepTile && stepTile.terrain === 'land' && stepTile.owner === null) {
            claimTile(state, cx, cy, player.id);
          }
          if (stepTile && stepTile.webOwner !== null && stepTile.webOwner !== player.id) {
            stepTile.webOwner = null;
          }
          cx += dx;
          cy += dy;
        }
      }

      // Spider leaves web on tile it departs
      if (piece.type === 'spider') {
        const prevTile = state.tiles[fromY][fromX];
        if (prevTile.terrain === 'land') {
          prevTile.webOwner = player.id;
        }
      }

      // Handle capture on landing
      let capturedEnemy = false;
      if (targetPiece) {
        capturedEnemy = true;
        if (targetPiece.owner === 0) {
          const bounty = state.config.rules.neutralBounty;
          player.gold += bounty;
          player.totalGoldEarned += bounty;
          state.lastEvents.push({
            id: `ev_${state.nextEntityId++}`,
            kind: 'gold',
            toX: move.x,
            toY: move.y,
            text: `+${bounty}g`,
            color: '#FFD43B',
          });
        }
        player.piecesCaptured += 1;

        if (piece.type === 'dragon') {
          piece.dragonCopiedType = targetPiece.type === 'boat' ? 'knight' : targetPiece.type;
        }

        removePieceById(state, targetPiece.id);
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'capture',
          fromX,
          fromY,
          toX: move.x,
          toY: move.y,
          color: playerColor,
          pieceType: targetPiece.type,
        });

        state.logs.push({
          id: `log_${state.nextEntityId++}`,
          round: state.round,
          playerId: player.id,
          text: `${player.name}'s ${UNIT_DEFINITIONS[piece.type].name} captured ${UNIT_DEFINITIONS[targetPiece.type].name}!`,
          kind: 'capture',
        });
      }

      if (move.kind === 'teleport' && move.viaPortal) {
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'portal',
          fromX: move.viaPortal.x,
          fromY: move.viaPortal.y,
          toX: move.x,
          toY: move.y,
          color: '#B14AED',
        });
      } else {
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'move',
          fromX,
          fromY,
          toX: move.x,
          toY: move.y,
          color: playerColor,
          pieceType: piece.type,
        });
      }

      const wasEnemyCap = targetTile.building?.type === 'capital' && targetTile.building.owner !== player.id;
      piece.x = move.x;
      piece.y = move.y;
      piece.hasMoved = true;

      if (targetTile.terrain === 'land') {
        claimTile(state, move.x, move.y, player.id);
      }

      // Snake poison on capture
      if (piece.type === 'snake' && capturedEnemy) {
        targetTile.poisonTurns = GAME_NUMBERS.POISON_ROUNDS;
        state.lastEvents.push({
          id: `ev_${state.nextEntityId++}`,
          kind: 'poison',
          toX: move.x,
          toY: move.y,
          color: '#74D134',
        });
        state.logs.push({
          id: `log_${state.nextEntityId++}`,
          round: state.round,
          playerId: player.id,
          text: `${player.name}'s Snake poisoned tile (${move.x}, ${move.y}) for ${GAME_NUMBERS.POISON_ROUNDS} rounds!`,
          kind: 'capture',
        });
      }

      checkSoldierPromotion(state, piece, wasEnemyCap);
      state.actionLog.push(action);
      evaluateWinConditions(state);
      return { state };
    }

    case 'SPAWN_UNIT': {
      if (action.unitType === 'portal') {
        return applyAction(prevState, {
          type: 'BUILD_STRUCTURE',
          playerId: action.playerId,
          buildingType: 'portal',
          x: action.x,
          y: action.y,
        });
      }
      const cost = getUnitCost(state, action.unitType);
      if (player.gold < cost) return { state: prevState, error: 'Not enough gold.' };
      const valid = getSpawnTilesForUnit(state, player.id, action.unitType);
      if (!valid.some((t) => t.x === action.x && t.y === action.y)) {
        return { state: prevState, error: 'Invalid spawn tile.' };
      }

      player.gold -= cost;
      const newPiece: Piece = {
        id: `p_${state.nextEntityId++}`,
        type: action.unitType,
        owner: player.id,
        x: action.x,
        y: action.y,
        hasMoved: false,
        cargo: null,
        dragonCopiedType: action.unitType === 'dragon' ? 'knight' : undefined,
      };
      state.pieces.push(newPiece);

      state.lastEvents.push({
        id: `ev_${state.nextEntityId++}`,
        kind: 'build',
        toX: action.x,
        toY: action.y,
        color: playerColor,
        pieceType: action.unitType,
      });

      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} spawned a ${UNIT_DEFINITIONS[action.unitType].name} (-${cost}g).`,
        kind: 'spawn',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'BUILD_STRUCTURE': {
      const isBuilder = Boolean(action.builderId);
      const isFreeSecondPortal = action.buildingType === 'portal' && Boolean(player.pendingPortalA);
      const cost = isFreeSecondPortal ? 0 : getBuildingCost(state, action.buildingType, isBuilder);
      if (player.gold < cost) return { state: prevState, error: 'Not enough gold.' };

      const valid = getBuildTiles(state, player.id, action.buildingType, action.builderId);
      if (!valid.some((t) => t.x === action.x && t.y === action.y)) {
        return { state: prevState, error: 'Invalid build tile.' };
      }

      if (action.builderId) {
        const builder = state.pieces.find((p) => p.id === action.builderId && p.owner === player.id);
        if (!builder || builder.hasMoved) return { state: prevState, error: 'Builder unavailable.' };
        builder.hasMoved = true;
      }

      player.gold -= cost;
      const tile = state.tiles[action.y][action.x];

      if (action.buildingType === 'portal') {
        if (!player.pendingPortalA) {
          tile.building = {
            type: 'portal',
            owner: player.id,
            portalLabel: 'A',
          };
          player.pendingPortalA = { x: action.x, y: action.y };
        } else {
          const ax = player.pendingPortalA.x;
          const ay = player.pendingPortalA.y;
          const portalATile = state.tiles[ay]?.[ax];
          if (portalATile?.building?.type === 'portal' && portalATile.building.owner === player.id) {
            portalATile.building.linkedX = action.x;
            portalATile.building.linkedY = action.y;
            tile.building = {
              type: 'portal',
              owner: player.id,
              portalLabel: 'B',
              linkedX: ax,
              linkedY: ay,
            };
          } else {
            tile.building = {
              type: 'portal',
              owner: player.id,
              portalLabel: 'A',
            };
            player.pendingPortalA = { x: action.x, y: action.y };
          }
          if (tile.building.portalLabel === 'B') {
            player.pendingPortalA = null;
          }
        }
      } else {
        tile.building = {
          type: action.buildingType,
          owner: player.id,
        };
      }

      state.lastEvents.push({
        id: `ev_${state.nextEntityId++}`,
        kind: 'build',
        toX: action.x,
        toY: action.y,
        color: playerColor,
      });

      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} built a ${action.buildingType}${cost > 0 ? ` (-${cost}g)` : ' (linked)'}.`,
        kind: 'build',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'REBUILD_CAPITAL': {
      const cost = getBuildingCost(state, 'capital');
      if (!player.capitalLost || hasCapital(state, player.id)) {
        return { state: prevState, error: 'You already have a Capital.' };
      }
      if (countFarms(state, player.id) < 1) {
        return { state: prevState, error: 'Need at least 1 Farm to rebuild Capital.' };
      }
      if (player.gold < cost) return { state: prevState, error: 'Not enough gold.' };

      const tile = state.tiles[action.y]?.[action.x];
      if (!tile || tile.terrain !== 'land' || tile.owner !== player.id || tile.building || getPieceAt(state, action.x, action.y)) {
        return { state: prevState, error: 'Invalid tile for Capital.' };
      }

      player.gold -= cost;
      player.capitalLost = false;
      tile.building = { type: 'capital', owner: player.id };
      state.lastEvents.push({
        id: `ev_${state.nextEntityId++}`,
        kind: 'build',
        toX: action.x,
        toY: action.y,
        color: playerColor,
      });
      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} rebuilt their Capital!`,
        kind: 'build',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'ARM_NUKE': {
      const nuke = state.pieces.find((p) => p.id === action.pieceId && p.owner === player.id && p.type === 'nuke');
      if (!nuke || nuke.nukeArmed) return { state: prevState, error: 'Cannot arm Nuke.' };
      nuke.nukeArmed = true;
      nuke.nukeTurnsLeft = GAME_NUMBERS.NUKE_ROUNDS_FUSE;
      nuke.hasMoved = true;

      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} armed a Nuke at (${nuke.x}, ${nuke.y})! Detonates in 1 round!`,
        kind: 'nuke',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'SEND_DIPLOMACY_OFFER': {
      const { offer } = action;
      const target = state.players.find((p) => p.id === offer.toPlayerId && p.alive);
      if (!target || target.id === player.id) return { state: prevState, error: 'Invalid target.' };
      if (offer.giveType === 'gold' && (offer.giveGold <= 0 || player.gold < offer.giveGold)) {
        return { state: prevState, error: 'Not enough gold for gift.' };
      }

      // Pure gold gift applies immediately!
      if (offer.giveType === 'gold' && offer.receiveType === 'none') {
        player.gold -= offer.giveGold;
        target.gold += offer.giveGold;
        target.totalGoldEarned += offer.giveGold;
        state.logs.push({
          id: `log_${state.nextEntityId++}`,
          round: state.round,
          playerId: player.id,
          text: `${player.name} sent ${offer.giveGold}g to ${target.name}.`,
          kind: 'diplomacy',
        });
        state.actionLog.push(action);
        evaluateWinConditions(state);
        return { state };
      }

      state.pendingOffers.push({
        ...offer,
        id: `offer_${state.nextEntityId++}`,
      });
      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} sent a ${offer.giveType} proposal to ${target.name}.`,
        kind: 'diplomacy',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'RESPOND_DIPLOMACY_OFFER': {
      const idx = state.pendingOffers.findIndex((o) => o.id === action.offerId);
      if (idx === -1) return { state: prevState, error: 'Offer not found.' };
      const offer = state.pendingOffers[idx];
      if (offer.toPlayerId !== player.id) return { state: prevState, error: 'Not your offer.' };
      state.pendingOffers.splice(idx, 1);

      const sender = state.players.find((p) => p.id === offer.fromPlayerId);
      if (!sender || !sender.alive) return { state };

      if (!action.accept) {
        state.logs.push({
          id: `log_${state.nextEntityId++}`,
          round: state.round,
          playerId: player.id,
          text: `${player.name} declined ${sender.name}'s proposal.`,
          kind: 'diplomacy',
        });
        state.actionLog.push(action);
        return { state };
      }

      // Check gold transfer validity
      if (offer.giveType === 'gold' && sender.gold < offer.giveGold) {
        return { state: prevState, error: 'Sender lacks gold.' };
      }
      if (offer.receiveType === 'gold' && player.gold < offer.receiveGold) {
        return { state: prevState, error: 'Not enough gold to accept.' };
      }

      if (offer.giveType === 'gold') {
        sender.gold -= offer.giveGold;
        player.gold += offer.giveGold;
        player.totalGoldEarned += offer.giveGold;
      }
      if (offer.receiveType === 'gold') {
        player.gold -= offer.receiveGold;
        sender.gold += offer.receiveGold;
        sender.totalGoldEarned += offer.receiveGold;
      }

      if (offer.giveType === 'alliance' || offer.receiveType === 'alliance') {
        setRelation(state, sender.id, player.id, 'alliance', 0);
      } else if (offer.giveType === 'peace' || offer.receiveType === 'peace') {
        const turns = Math.max(offer.givePeaceTurns || 0, offer.receivePeaceTurns || 0, GAME_NUMBERS.MIN_PEACE_TURNS);
        setRelation(state, sender.id, player.id, 'peace', turns);
      }

      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} accepted ${sender.name}'s diplomacy deal!`,
        kind: 'diplomacy',
      });
      state.actionLog.push(action);
      evaluateWinConditions(state);
      return { state };
    }

    case 'DECLARE_WAR': {
      const target = state.players.find((p) => p.id === action.targetPlayerId && p.alive);
      if (!target || target.id === player.id) return { state: prevState, error: 'Invalid war target.' };
      const rel = getRelation(state, player.id, target.id);
      if (rel.status === 'war') return { state };
      setRelation(state, player.id, target.id, 'war', 0);
      state.logs.push({
        id: `log_${state.nextEntityId++}`,
        round: state.round,
        playerId: player.id,
        text: `${player.name} DECLARED WAR on ${target.name}!`,
        kind: 'diplomacy',
      });
      state.actionLog.push(action);
      return { state };
    }

    case 'END_TURN': {
      // If player lost capital and still hasn't rebuilt and cannot afford or chose not to? Check once more on turn end?
      // Rules allow them to earn income first or rebuild next turn if they still have farm+piece.
      state.actionLog.push(action);
      startNextPlayerTurn(state);
      return { state };
    }
  }
}

export function isTileWalkable(state: GameState, x: number, y: number): boolean {
  const tile = state.tiles[y]?.[x];
  return tile ? isWalkableForLand(tile) : false;
}
