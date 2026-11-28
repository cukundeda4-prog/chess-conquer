import { UNIT_DEFINITIONS } from '../engine/config';
import { areAllied, canCapturePlayer, getRelation } from '../engine/diplomacy';
import { getLegalMovesForPiece, getPieceAt } from '../engine/pieces';
import { nextRng } from '../engine/rng';
import {
  applyAction,
  getActivePlayer,
  getBuildingCost,
  getBuildTiles,
  getSpawnTilesForUnit,
  getUnitCost,
} from '../engine/rules';
import { computePlayerIncome } from '../engine/state';
import type { AiDifficulty, GameAction, GameState, PieceType } from '../engine/types';
import { countFarms, countLandTiles, hasCapital } from '../engine/win';

const PIECE_VALUES: Record<PieceType, number> = {
  soldier: 2,
  builder: 3,
  boat: 3,
  knight: 4,
  bishop: 4,
  snake: 4.5,
  rook: 5,
  spider: 5,
  catapult: 6,
  portal: 6,
  airplane: 8,
  queen: 9,
  nuke: 9,
  dragon: 10,
};

function evaluateStateForPlayer(state: GameState, playerId: number): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) return -99999;
  if (state.winnerPlayerIds !== null) {
    return state.winnerPlayerIds.includes(playerId) ? 99999 : -99999;
  }

  const { byPlayer } = countLandTiles(state);
  const myTiles = byPlayer[playerId] ?? 0;
  const myIncome = computePlayerIncome(state, playerId);
  const myCap = state.tiles.flat().find((t) => t.building?.type === 'capital' && t.building.owner === playerId);

  let score = myTiles * 2.4 + myIncome * 3.2 + player.gold * 0.45;
  if (myCap) score += 25;
  else score -= 30;

  let enemyThreatToCap = 0;
  for (const piece of state.pieces) {
    const val = PIECE_VALUES[piece.type] ?? 3;
    if (piece.owner === playerId) {
      score += val * 3.0;
      if (piece.cargo) score += (PIECE_VALUES[piece.cargo.type] ?? 2) * 2.5;
      // Reward advancing toward nearest enemy capital
      for (const other of state.players) {
        if (other.id !== playerId && other.alive && !areAllied(state, playerId, other.id)) {
          const d = Math.abs(piece.x - other.startX) + Math.abs(piece.y - other.startY);
          score += Math.max(0, 20 - d) * 0.12;
        }
      }
    } else if (piece.owner > 0 && !areAllied(state, playerId, piece.owner)) {
      score -= val * 2.4;
      if (myCap) {
        const dist = Math.abs(piece.x - myCap.x) + Math.abs(piece.y - myCap.y);
        if (dist <= 3) {
          enemyThreatToCap += (4 - dist) * val * 1.6;
        }
      }
    }
  }

  // Penalize enemy tiles & income slightly
  for (const other of state.players) {
    if (other.id !== playerId && other.alive && !areAllied(state, playerId, other.id)) {
      score -= (byPlayer[other.id] ?? 0) * 0.7;
      score -= computePlayerIncome(state, other.id) * 0.9;
    }
  }

  score -= enemyThreatToCap;
  return score;
}

function generateCandidateActions(state: GameState, playerId: number, difficulty: AiDifficulty): GameAction[] {
  const active = getActivePlayer(state);
  if (!active || active.id !== playerId || !active.alive) return [];

  const candidates: GameAction[] = [];

  // 1. Pending diplomacy offers
  for (const offer of state.pendingOffers) {
    if (offer.toPlayerId === playerId) {
      const sender = state.players.find((p) => p.id === offer.fromPlayerId);
      const { byPlayer } = countLandTiles(state);
      const myStrength = (byPlayer[playerId] ?? 0) + state.pieces.filter((p) => p.owner === playerId).length * 2;
      const theirStrength = sender
        ? (byPlayer[sender.id] ?? 0) + state.pieces.filter((p) => p.owner === sender.id).length * 2
        : 0;
      const accept =
        difficulty === 'easy'
          ? state.round % 2 === 0
          : theirStrength >= myStrength * 0.9 || offer.giveGold > 5;
      candidates.push({ type: 'RESPOND_DIPLOMACY_OFFER', playerId, offerId: offer.id, accept });
      return candidates;
    }
  }

  // 2. Rebuild capital immediately if lost & affordable
  if (active.capitalLost && !hasCapital(state, playerId)) {
    const cost = getBuildingCost(state, 'capital');
    if (active.gold >= cost && countFarms(state, playerId) >= 1) {
      const spots = getBuildTiles(state, playerId, 'capital');
      if (spots.length > 0) {
        candidates.push({ type: 'REBUILD_CAPITAL', playerId, x: spots[0].x, y: spots[0].y });
        return candidates;
      }
    }
  }

  // 3. Arm nuke if it has >= 2 enemy pieces/buildings in 3x3 and no friendly high-value loss
  for (const p of state.pieces) {
    if (p.owner === playerId && p.type === 'nuke' && !p.nukeArmed) {
      let enemyHits = 0;
      let friendlyHits = 0;
      for (const other of state.pieces) {
        if (Math.abs(other.x - p.x) <= 1 && Math.abs(other.y - p.y) <= 1) {
          if (other.owner === playerId) friendlyHits++;
          else if (other.owner > 0 && !areAllied(state, playerId, other.owner)) enemyHits++;
        }
      }
      if (enemyHits >= 2 && friendlyHits <= 1) {
        candidates.push({ type: 'ARM_NUKE', playerId, pieceId: p.id });
      }
    }
  }

  // 4. Piece moves (including captures, ranged fire, teleports)
  const myPieces = state.pieces.filter((p) => p.owner === playerId && !p.hasMoved);
  for (const piece of myPieces) {
    const moves = getLegalMovesForPiece(state, piece);
    // For performance on large maps, prioritize captures, teleports, and top territory moves
    const scoredMoves = moves.map((m) => {
      let quick = 0;
      const occ = getPieceAt(state, m.x, m.y);
      const tile = state.tiles[m.y][m.x];
      if (occ && canCapturePlayer(state, playerId, occ.owner)) {
        quick += 20 + (PIECE_VALUES[occ.type] ?? 3) * 3;
      }
      if (tile.building?.type === 'capital' && tile.building.owner !== playerId) {
        quick += 100;
      }
      if (tile.owner === null) quick += 4;
      else if (tile.owner !== playerId) quick += 7;
      if (m.kind === 'teleport') quick += 5;
      if (m.kind === 'disembark') quick += 8;
      return { m, quick };
    });
    scoredMoves.sort((a, b) => b.quick - a.quick);
    const limit = difficulty === 'hard' ? 8 : difficulty === 'medium' ? 6 : 12;
    for (const { m } of scoredMoves.slice(0, limit)) {
      candidates.push({ type: 'MOVE_PIECE', playerId, pieceId: piece.id, toX: m.x, toY: m.y });
    }
  }

  // 5. Build Farm / Dock / Portal
  const farmCount = countFarms(state, playerId);
  const farmCost = getBuildingCost(state, 'farm');
  if (active.gold >= farmCost && farmCount < (difficulty === 'easy' ? 3 : 6)) {
    const farmSpots = getBuildTiles(state, playerId, 'farm');
    if (farmSpots.length > 0) {
      // Pick spot away from frontlines or near capital
      farmSpots.sort((a, b) => {
        const da = Math.abs(a.x - active.startX) + Math.abs(a.y - active.startY);
        const db = Math.abs(b.x - active.startX) + Math.abs(b.y - active.startY);
        return da - db;
      });
      candidates.push({
        type: 'BUILD_STRUCTURE',
        playerId,
        buildingType: 'farm',
        x: farmSpots[0].x,
        y: farmSpots[0].y,
      });
    }
  }

  // Dock if map has water and player has < 1 dock and plenty of gold
  if (active.gold >= getBuildingCost(state, 'dock') && state.round >= 3) {
    const ownDocks = state.tiles.flat().filter((t) => t.building?.type === 'dock' && t.building.owner === playerId).length;
    if (ownDocks === 0) {
      const dockSpots = getBuildTiles(state, playerId, 'dock');
      if (dockSpots.length > 0) {
        candidates.push({
          type: 'BUILD_STRUCTURE',
          playerId,
          buildingType: 'dock',
          x: dockSpots[0].x,
          y: dockSpots[0].y,
        });
      }
    }
  }

  // 6. Spawn units
  const spawnOrder: PieceType[] =
    state.config.mode === 'classic'
      ? ['queen', 'rook', 'knight', 'bishop', 'soldier', 'boat']
      : ['queen', 'dragon', 'airplane', 'rook', 'catapult', 'knight', 'spider', 'bishop', 'snake', 'soldier', 'boat'];

  for (const uType of spawnOrder) {
    if (!state.config.rules.enabledUnits[uType]) continue;
    const cost = getUnitCost(state, uType);
    if (active.gold >= cost) {
      const spots = getSpawnTilesForUnit(state, playerId, uType);
      if (spots.length > 0) {
        candidates.push({ type: 'SPAWN_UNIT', playerId, unitType: uType, x: spots[0].x, y: spots[0].y });
        if (difficulty !== 'easy') break; // avoid bloating search with every unit
      }
    }
  }

  return candidates;
}

export function chooseBestAiAction(
  state: GameState,
  playerId: number,
  difficulty: AiDifficulty
): GameAction {
  const active = getActivePlayer(state);
  if (!active || active.id !== playerId || !active.alive || state.winnerPlayerIds !== null) {
    return { type: 'END_TURN', playerId };
  }

  // Hard AI occasional smart diplomacy (once at start of turn when round >= 4)
  if (difficulty === 'hard' && state.round >= 4 && state.pieces.every((p) => p.owner !== playerId || !p.hasMoved)) {
    const { byPlayer } = countLandTiles(state);
    const myTiles = byPlayer[playerId] ?? 0;
    const enemies = state.players.filter((p) => p.id !== playerId && p.alive);
    for (const enemy of enemies) {
      const rel = getRelation(state, playerId, enemy.id);
      const theirTiles = byPlayer[enemy.id] ?? 0;
      if (rel.status === 'war' && theirTiles > myTiles * 1.6 && enemies.length >= 2 && state.round % 5 === 0) {
        return {
          type: 'SEND_DIPLOMACY_OFFER',
          playerId,
          offer: {
            fromPlayerId: playerId,
            toPlayerId: enemy.id,
            giveType: 'peace',
            giveGold: 0,
            givePeaceTurns: 5,
            receiveType: 'peace',
            receiveGold: 0,
            receivePeaceTurns: 5,
          },
        };
      }
      if (rel.status === 'peace' && myTiles > theirTiles * 1.8 && state.round % 6 === 0) {
        return { type: 'DECLARE_WAR', playerId, targetPlayerId: enemy.id };
      }
    }
  }

  const candidates = generateCandidateActions(state, playerId, difficulty);
  if (candidates.length === 0) {
    return { type: 'END_TURN', playerId };
  }

  if (difficulty === 'easy') {
    // Prioritize captures 60% of the time, otherwise random action
    const captures = candidates.filter((c) => {
      if (c.type !== 'MOVE_PIECE') return false;
      return Boolean(getPieceAt(state, c.toX, c.toY));
    });
    const r1 = nextRng(state.rngState + state.turnStep * 17);
    if (captures.length > 0 && r1.value < 0.7) {
      return captures[Math.floor(r1.value * captures.length) % captures.length];
    }
    const farms = candidates.filter((c) => c.type === 'BUILD_STRUCTURE' && c.buildingType === 'farm');
    if (farms.length > 0 && r1.value < 0.25) {
      return farms[0];
    }
    return candidates[Math.floor(r1.value * candidates.length) % candidates.length];
  }

  const baselineScore = evaluateStateForPlayer(state, playerId);
  let bestAction: GameAction = { type: 'END_TURN', playerId };
  let bestScore = baselineScore - 0.1;

  for (const action of candidates) {
    const res = applyAction(state, action);
    if (res.error) continue;
    let score = evaluateStateForPlayer(res.state, playerId);

    // Bonus for building farms early
    if (action.type === 'BUILD_STRUCTURE' && action.buildingType === 'farm') {
      score += state.round < 10 ? 6.5 : 3.5;
    }
    if (action.type === 'SPAWN_UNIT') {
      score += (UNIT_DEFINITIONS[action.unitType].cost * 0.4) + 2.5;
    }

    // 2-ply lookahead for Hard AI: check best follow-up move or opponent counter
    if (difficulty === 'hard' && res.state.winnerPlayerIds === null) {
      const followUps = generateCandidateActions(res.state, playerId, 'medium').slice(0, 4);
      let bestFollow = score;
      for (const f of followUps) {
        const res2 = applyAction(res.state, f);
        if (!res2.error) {
          const s2 = evaluateStateForPlayer(res2.state, playerId);
          if (s2 > bestFollow) bestFollow = s2;
        }
      }
      score = score * 0.6 + bestFollow * 0.4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}
