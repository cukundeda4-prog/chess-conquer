import { areAllied, canCapturePlayer } from './diplomacy';
import type { GameState, LegalMove, Piece, PieceType, Tile } from './types';

function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.width && y < state.height;
}

export function getPieceAt(state: GameState, x: number, y: number): Piece | undefined {
  return state.pieces.find((p) => p.x === x && p.y === y);
}

export function isWalkableForLand(tile: Tile): boolean {
  if (tile.poisonTurns > 0) return false;
  if (tile.terrain === 'land') return true;
  if (tile.terrain === 'water' && tile.building?.type === 'bridge') return true;
  return false;
}

function isPassableAllyOrEmpty(state: GameState, piece: Piece, tile: Tile): boolean {
  const occ = getPieceAt(state, tile.x, tile.y);
  if (!occ) return true;
  // Allied pieces can pass through each other's tiles (cannot stop on occupied allied tile unless embarking onto Boat)
  return areAllied(state, piece.owner, occ.owner) && occ.owner !== 0;
}

function addPortalTeleportMoves(state: GameState, piece: Piece, moves: LegalMove[]): void {
  // If any move lands on an owned/allied portal that has a linked partner, add a teleport move to the linked portal
  const seen = new Set(moves.map((m) => `${m.x},${m.y},${m.kind}`));
  const baseMoves = [...moves];
  for (const m of baseMoves) {
    const tile = state.tiles[m.y]?.[m.x];
    if (!tile?.building || tile.building.type !== 'portal') continue;
    if (!areAllied(state, piece.owner, tile.building.owner)) continue;
    const lx = tile.building.linkedX;
    const ly = tile.building.linkedY;
    if (lx === undefined || ly === undefined) continue;
    const destTile = state.tiles[ly]?.[lx];
    if (!destTile || !isWalkableForLand(destTile)) continue;
    const destOcc = getPieceAt(state, lx, ly);
    if (destOcc && !canCapturePlayer(state, piece.owner, destOcc.owner)) continue;
    const key = `${lx},${ly},teleport`;
    if (!seen.has(key)) {
      seen.add(key);
      moves.push({
        x: lx,
        y: ly,
        kind: 'teleport',
        viaPortal: { x: m.x, y: m.y },
      });
    }
  }
}

function getSliderMoves(
  state: GameState,
  piece: Piece,
  dirs: [number, number][],
  maxDist = 99
): LegalMove[] {
  const moves: LegalMove[] = [];
  for (const [dx, dy] of dirs) {
    for (let step = 1; step <= maxDist; step++) {
      const nx = piece.x + dx * step;
      const ny = piece.y + dy * step;
      if (!inBounds(state, nx, ny)) break;
      const tile = state.tiles[ny][nx];
      if (!isWalkableForLand(tile)) break;

      const occ = getPieceAt(state, nx, ny);
      if (!occ) {
        moves.push({ x: nx, y: ny, kind: 'move' });
        // Enemy spider web stops sliders from passing further through this tile
        if (tile.webOwner !== null && !areAllied(state, piece.owner, tile.webOwner)) {
          break;
        }
      } else {
        if (canCapturePlayer(state, piece.owner, occ.owner)) {
          moves.push({ x: nx, y: ny, kind: 'capture' });
          break;
        } else if (occ.type === 'boat' && occ.owner === piece.owner && !occ.cargo && piece.type !== 'boat') {
          moves.push({ x: nx, y: ny, kind: 'embark' });
          break;
        } else if (areAllied(state, piece.owner, occ.owner)) {
          // Can pass through allied unit, cannot land on it
          if (tile.webOwner !== null && !areAllied(state, piece.owner, tile.webOwner)) {
            break;
          }
          continue;
        } else {
          break;
        }
      }
    }
  }
  return moves;
}

function getMovesForPattern(state: GameState, piece: Piece, patternType: PieceType): LegalMove[] {
  const moves: LegalMove[] = [];
  const ortho: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const diag: [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const all8: [number, number][] = [...ortho, ...diag];

  switch (patternType) {
    case 'soldier': {
      // 1 tile orthogonal move (to empty land or embark on friendly boat)
      for (const [dx, dy] of ortho) {
        const nx = piece.x + dx;
        const ny = piece.y + dy;
        if (!inBounds(state, nx, ny)) continue;
        const tile = state.tiles[ny][nx];
        const occ = getPieceAt(state, nx, ny);
        if (occ && occ.type === 'boat' && occ.owner === piece.owner && !occ.cargo) {
          moves.push({ x: nx, y: ny, kind: 'embark' });
          continue;
        }
        if (!isWalkableForLand(tile)) continue;
        if (!occ) {
          moves.push({ x: nx, y: ny, kind: 'move' });
        }
      }
      // Captures 1 tile diagonally onto enemy/neutral piece
      for (const [dx, dy] of diag) {
        const nx = piece.x + dx;
        const ny = piece.y + dy;
        if (!inBounds(state, nx, ny)) continue;
        const tile = state.tiles[ny][nx];
        if (!isWalkableForLand(tile)) continue;
        const occ = getPieceAt(state, nx, ny);
        if (occ && canCapturePlayer(state, piece.owner, occ.owner)) {
          moves.push({ x: nx, y: ny, kind: 'capture' });
        }
      }
      break;
    }

    case 'knight': {
      const jumps: [number, number][] = [
        [1, 2],
        [2, 1],
        [-1, 2],
        [-2, 1],
        [1, -2],
        [2, -1],
        [-1, -2],
        [-2, -1],
      ];
      for (const [dx, dy] of jumps) {
        const nx = piece.x + dx;
        const ny = piece.y + dy;
        if (!inBounds(state, nx, ny)) continue;
        const tile = state.tiles[ny][nx];
        const occ = getPieceAt(state, nx, ny);
        if (occ && occ.type === 'boat' && occ.owner === piece.owner && !occ.cargo) {
          moves.push({ x: nx, y: ny, kind: 'embark' });
          continue;
        }
        if (!isWalkableForLand(tile)) continue;
        if (!occ) {
          moves.push({ x: nx, y: ny, kind: 'move' });
        } else if (canCapturePlayer(state, piece.owner, occ.owner)) {
          moves.push({ x: nx, y: ny, kind: 'capture' });
        }
      }
      break;
    }

    case 'bishop':
      moves.push(...getSliderMoves(state, piece, diag));
      break;

    case 'rook':
      moves.push(...getSliderMoves(state, piece, ortho));
      break;

    case 'queen':
      moves.push(...getSliderMoves(state, piece, all8));
      break;

    case 'builder':
    case 'nuke':
    case 'snake': {
      for (const [dx, dy] of all8) {
        const nx = piece.x + dx;
        const ny = piece.y + dy;
        if (!inBounds(state, nx, ny)) continue;
        const tile = state.tiles[ny][nx];
        const occ = getPieceAt(state, nx, ny);
        if (occ && occ.type === 'boat' && occ.owner === piece.owner && !occ.cargo) {
          moves.push({ x: nx, y: ny, kind: 'embark' });
          continue;
        }
        if (!isWalkableForLand(tile)) continue;
        if (!occ) {
          moves.push({ x: nx, y: ny, kind: 'move' });
        } else if (canCapturePlayer(state, piece.owner, occ.owner)) {
          moves.push({ x: nx, y: ny, kind: 'capture' });
        }
      }
      break;
    }

    case 'spider': {
      // Moves 1-2 tiles in any direction on land (cannot hop across water)
      moves.push(...getSliderMoves(state, piece, all8, 2));
      break;
    }

    case 'airplane': {
      // Flies over water and pieces, up to 4 tiles in 8 directions, captures only on landing
      for (const [dx, dy] of all8) {
        for (let step = 1; step <= 4; step++) {
          const nx = piece.x + dx * step;
          const ny = piece.y + dy * step;
          if (!inBounds(state, nx, ny)) break;
          const tile = state.tiles[ny][nx];
          if (tile.terrain === 'void' || tile.poisonTurns > 0) continue;
          if (!isWalkableForLand(tile)) continue;
          const occ = getPieceAt(state, nx, ny);
          if (!occ) {
            moves.push({ x: nx, y: ny, kind: 'move' });
          } else if (canCapturePlayer(state, piece.owner, occ.owner)) {
            moves.push({ x: nx, y: ny, kind: 'capture' });
          }
        }
      }
      break;
    }

    case 'catapult': {
      // 1-tile reposition move
      for (const [dx, dy] of all8) {
        const nx = piece.x + dx;
        const ny = piece.y + dy;
        if (!inBounds(state, nx, ny)) continue;
        const tile = state.tiles[ny][nx];
        const occ = getPieceAt(state, nx, ny);
        if (occ && occ.type === 'boat' && occ.owner === piece.owner && !occ.cargo) {
          moves.push({ x: nx, y: ny, kind: 'embark' });
          continue;
        }
        if (!isWalkableForLand(tile)) continue;
        if (!occ) {
          moves.push({ x: nx, y: ny, kind: 'move' });
        }
      }
      // Ranged fire: exactly 3 tiles away in straight 8 directions if not reloading
      if (!piece.catapultReload || piece.catapultReload <= 0) {
        for (const [dx, dy] of all8) {
          const tx = piece.x + dx * 3;
          const ty = piece.y + dy * 3;
          if (!inBounds(state, tx, ty)) continue;
          const tile = state.tiles[ty][tx];
          if (tile.terrain === 'void') continue;
          const occ = getPieceAt(state, tx, ty);
          if (occ && canCapturePlayer(state, piece.owner, occ.owner)) {
            moves.push({ x: tx, y: ty, kind: 'ranged_fire' });
          } else if (
            !occ &&
            tile.building &&
            tile.building.owner !== piece.owner &&
            !areAllied(state, piece.owner, tile.building.owner)
          ) {
            moves.push({ x: tx, y: ty, kind: 'ranged_fire' });
          }
        }
      }
      break;
    }

    case 'boat': {
      // BFS up to 3 water steps; can also disembark cargo onto adjacent land tile
      const visited = new Set<string>([`${piece.x},${piece.y}`]);
      const queue: { x: number; y: number; dist: number }[] = [{ x: piece.x, y: piece.y, dist: 0 }];

      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur.dist >= 3) continue;
        for (const [dx, dy] of all8) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (!inBounds(state, nx, ny)) continue;
          const key = `${nx},${ny}`;
          if (visited.has(key)) continue;
          const tile = state.tiles[ny][nx];
          if (tile.terrain !== 'water' || tile.poisonTurns > 0) continue;
          const occ = getPieceAt(state, nx, ny);
          if (!occ) {
            visited.add(key);
            moves.push({ x: nx, y: ny, kind: 'move' });
            queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
          } else if (isPassableAllyOrEmpty(state, piece, tile)) {
            visited.add(key);
            queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
          }
        }
      }

      // Disembark cargo onto any adjacent land tile (empty or enemy-capturable)
      if (piece.cargo) {
        for (const [dx, dy] of all8) {
          const nx = piece.x + dx;
          const ny = piece.y + dy;
          if (!inBounds(state, nx, ny)) continue;
          const tile = state.tiles[ny][nx];
          if (!isWalkableForLand(tile)) continue;
          const occ = getPieceAt(state, nx, ny);
          if (!occ || canCapturePlayer(state, piece.owner, occ.owner)) {
            moves.push({ x: nx, y: ny, kind: 'disembark' });
          }
        }
      }
      break;
    }

    case 'dragon': {
      const copied = piece.dragonCopiedType ?? 'knight';
      return getMovesForPattern(state, piece, copied === 'dragon' ? 'knight' : copied);
    }

    case 'portal':
      break;
  }

  return moves;
}

export function getLegalMovesForPiece(state: GameState, piece: Piece): LegalMove[] {
  if (piece.hasMoved || piece.owner === 0) return [];
  const moves = getMovesForPattern(state, piece, piece.type);
  if (piece.type !== 'boat') {
    addPortalTeleportMoves(state, piece, moves);
  }
  return moves;
}
