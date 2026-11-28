import { areAllied } from './diplomacy';
import type { GameState } from './types';

export function countLandTiles(state: GameState): { totalLand: number; byPlayer: Record<number, number> } {
  let totalLand = 0;
  const byPlayer: Record<number, number> = {};
  for (const p of state.players) byPlayer[p.id] = 0;

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.terrain === 'land') {
        totalLand++;
        if (tile.owner !== null) {
          byPlayer[tile.owner] = (byPlayer[tile.owner] ?? 0) + 1;
        }
      }
    }
  }
  return { totalLand, byPlayer };
}

export function countFarms(state: GameState, playerId: number): number {
  let count = 0;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const b = state.tiles[y][x].building;
      if (b && b.type === 'farm' && b.owner === playerId) count++;
    }
  }
  return count;
}

export function hasCapital(state: GameState, playerId: number): boolean {
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const b = state.tiles[y][x].building;
      if (b && b.type === 'capital' && b.owner === playerId) return true;
    }
  }
  return false;
}

export function eliminatePlayer(state: GameState, playerId: number, reason: string): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive) return;
  player.alive = false;

  // Remaining tiles become neutral; buildings (except neutral farms?) stay or clear capital; pieces become neutral grey
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y][x];
      if (tile.owner === playerId) {
        tile.owner = null;
      }
      if (tile.building && tile.building.owner === playerId) {
        if (tile.building.type === 'capital') {
          tile.building = null;
        } else {
          tile.building.owner = 0;
        }
      }
      if (tile.webOwner === playerId) {
        tile.webOwner = null;
      }
    }
  }

  for (const piece of state.pieces) {
    if (piece.owner === playerId) {
      piece.owner = 0;
      piece.hasMoved = false;
      piece.nukeArmed = false;
    }
  }

  state.logs.push({
    id: `log_${state.nextEntityId++}`,
    round: state.round,
    playerId,
    text: `${player.name} was eliminated (${reason})!`,
    kind: 'system',
  });
}

export function checkCapitalEliminationAfterCapture(state: GameState, victimId: number): void {
  const victim = state.players.find((p) => p.id === victimId);
  if (!victim || !victim.alive) return;
  if (hasCapital(state, victimId)) return;

  victim.capitalLost = true;
  const farms = countFarms(state, victimId);
  const ownPieces = state.pieces.filter((p) => p.owner === victimId).length;
  // Can rebuild a Capital if they still own at least 1 farm AND 1 piece
  if (farms >= 1 && ownPieces >= 1) {
    state.logs.push({
      id: `log_${state.nextEntityId++}`,
      round: state.round,
      playerId: victimId,
      text: `${victim.name} lost their Capital! They must rebuild it for ${state.config.rules.capitalRebuildCost}g.`,
      kind: 'system',
    });
  } else {
    eliminatePlayer(state, victimId, 'Capital destroyed with no farm & unit to rebuild');
  }
}

export function evaluateWinConditions(state: GameState): void {
  if (state.winnerPlayerIds !== null) return;

  const alivePlayers = state.players.filter((p) => p.alive);
  if (alivePlayers.length === 0) {
    state.winnerPlayerIds = [];
    state.winReason = 'Mutual destruction — Draw!';
    return;
  }

  // Check if all alive players are allied to each other (or 1 player left)
  if (alivePlayers.length === 1) {
    state.winnerPlayerIds = [alivePlayers[0].id];
    state.winnerTeam = alivePlayers[0].team;
    state.winReason = `${alivePlayers[0].name} is the last ruler standing!`;
    return;
  }

  const allAllied = alivePlayers.every((a) => alivePlayers.every((b) => areAllied(state, a.id, b.id)));
  if (allAllied) {
    state.winnerPlayerIds = alivePlayers.map((p) => p.id);
    state.winReason = `Allied victory for ${alivePlayers.map((p) => p.name).join(' & ')}!`;
    return;
  }

  const { totalLand, byPlayer } = countLandTiles(state);

  if (state.config.winCondition === 'domination' && totalLand > 0) {
    const needed = Math.ceil((totalLand * state.config.dominationPercent) / 100);
    for (const p of alivePlayers) {
      // Allied teams can combine or single player
      const alliedTiles = alivePlayers
        .filter((other) => areAllied(state, p.id, other.id))
        .reduce((sum, other) => sum + (byPlayer[other.id] ?? 0), 0);
      if (alliedTiles >= needed) {
        const winners = alivePlayers.filter((other) => areAllied(state, p.id, other.id)).map((w) => w.id);
        state.winnerPlayerIds = winners;
        state.winReason = `Domination victory (${state.config.dominationPercent}%+ territory controlled)!`;
        return;
      }
    }
  }

  if (state.config.winCondition === 'gold') {
    for (const p of alivePlayers) {
      if (p.gold >= state.config.goldTarget) {
        const winners = alivePlayers.filter((other) => areAllied(state, p.id, other.id)).map((w) => w.id);
        state.winnerPlayerIds = winners;
        state.winReason = `Economic victory (${p.name} reached ${p.gold} gold)!`;
        return;
      }
    }
  }

  if (state.round > state.config.turnLimit) {
    let bestTiles = -1;
    let bestIds: number[] = [];
    for (const p of alivePlayers) {
      const t = byPlayer[p.id] ?? 0;
      if (t > bestTiles) {
        bestTiles = t;
        bestIds = [p.id];
      } else if (t === bestTiles) {
        bestIds.push(p.id);
      }
    }
    state.winnerPlayerIds = bestIds;
    state.winReason = `Turn limit (${state.config.turnLimit}) reached — highest territory wins!`;
  }
}
