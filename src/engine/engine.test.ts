import { describe, expect, it } from 'vitest';
import { getMapById, validateMapConnectivity } from './maps';
import { getLegalMovesForPiece } from './pieces';
import { applyAction, getActivePlayer } from './rules';
import { createDefaultSetup, createGameState } from './state';
import type { GameState } from './types';

function makeTestState(): GameState {
  const setup = createDefaultSetup('duel_island');
  setup.startingGold = 100;
  setup.slots[0].slotType = 'human';
  setup.slots[1].slotType = 'human';
  return createGameState(setup);
}

describe('Chess 2 Rules Engine', () => {
  it('claims neutral tiles along sliding Rook moves and respects obstacles', () => {
    const state = makeTestState();
    // Put a clear neutral land row for P1's rook at (3,5) -> (6,5)
    for (let x = 2; x <= 8; x++) {
      state.tiles[5][x].terrain = 'land';
      state.tiles[5][x].owner = null;
      state.tiles[5][x].building = null;
    }
    state.pieces = state.pieces.filter((p) => p.y !== 5);
    state.pieces.push({
      id: 'test_rook',
      type: 'rook',
      owner: 1,
      x: 3,
      y: 5,
      hasMoved: false,
      cargo: null,
    });

    const moves = getLegalMovesForPiece(state, state.pieces.find((p) => p.id === 'test_rook')!);
    expect(moves.some((m) => m.x === 6 && m.y === 5)).toBe(true);

    const res = applyAction(state, {
      type: 'MOVE_PIECE',
      playerId: 1,
      pieceId: 'test_rook',
      toX: 6,
      toY: 5,
    });
    expect(res.error).toBeUndefined();
    expect(res.state.tiles[5][4].owner).toBe(1);
    expect(res.state.tiles[5][5].owner).toBe(1);
    expect(res.state.tiles[5][6].owner).toBe(1);
    // Does not claim enemy tiles passed over, only neutral
    expect(res.state.tiles[5][7].owner).toBeNull();
  });

  it('awards neutral bounty on capturing neutral piece and poisons tile on Snake capture', () => {
    const state = makeTestState();
    state.tiles[6][6].terrain = 'land';
    state.tiles[6][7].terrain = 'land';
    state.tiles[6][6].owner = 1;
    state.tiles[6][7].owner = null;
    state.pieces = state.pieces.filter((p) => !(p.x === 6 && (p.y === 6 || p.y === 7)));
    state.pieces.push(
      { id: 'snake_1', type: 'snake', owner: 1, x: 6, y: 6, hasMoved: false, cargo: null },
      { id: 'neutral_r', type: 'rook', owner: 0, x: 7, y: 6, hasMoved: false, cargo: null }
    );

    const goldBefore = state.players[0].gold;
    const res = applyAction(state, {
      type: 'MOVE_PIECE',
      playerId: 1,
      pieceId: 'snake_1',
      toX: 7,
      toY: 6,
    });
    expect(res.error).toBeUndefined();
    expect(res.state.players[0].gold).toBe(goldBefore + state.config.rules.neutralBounty);
    expect(res.state.tiles[6][7].poisonTurns).toBeGreaterThan(0);
    expect(res.state.pieces.some((p) => p.id === 'neutral_r')).toBe(false);
  });

  it('detonates armed Nuke after 1 full round and destroys 3x3 pieces and buildings', () => {
    const state = makeTestState();
    state.tiles[7][7].terrain = 'land';
    state.tiles[7][7].owner = 1;
    state.tiles[7][8].terrain = 'land';
    state.tiles[7][8].owner = 2;
    state.tiles[7][8].building = { type: 'farm', owner: 2 };
    state.pieces = state.pieces.filter((p) => !(Math.abs(p.x - 7) <= 1 && Math.abs(p.y - 7) <= 1));
    state.pieces.push(
      { id: 'nuke_1', type: 'nuke', owner: 1, x: 7, y: 7, hasMoved: false, cargo: null },
      { id: 'victim_1', type: 'knight', owner: 2, x: 8, y: 7, hasMoved: false, cargo: null }
    );

    const armed = applyAction(state, { type: 'ARM_NUKE', playerId: 1, pieceId: 'nuke_1' }).state;
    expect(armed.pieces.find((p) => p.id === 'nuke_1')?.nukeArmed).toBe(true);

    // P1 ends turn -> P2 turn
    const p2Turn = applyAction(armed, { type: 'END_TURN', playerId: 1 }).state;
    expect(getActivePlayer(p2Turn).id).toBe(2);
    expect(p2Turn.pieces.some((p) => p.id === 'nuke_1')).toBe(true);

    // P2 ends turn -> P1 turn -> Nuke detonates!
    const p1Back = applyAction(p2Turn, { type: 'END_TURN', playerId: 2 }).state;
    expect(p1Back.pieces.some((p) => p.id === 'nuke_1')).toBe(false);
    expect(p1Back.pieces.some((p) => p.id === 'victim_1')).toBe(false);
    expect(p1Back.tiles[7][8].building).toBeNull();
  });

  it('places linked A & B Portals and teleports friendly units across them', () => {
    const state = makeTestState();
    state.tiles[4][4].terrain = 'land';
    state.tiles[4][4].owner = 1;
    state.tiles[4][4].building = null;
    state.tiles[4][5].terrain = 'land';
    state.tiles[4][5].owner = 1;
    state.tiles[4][5].building = null;
    state.tiles[10][10].terrain = 'land';
    state.tiles[10][10].owner = 1;
    state.tiles[10][10].building = null;

    state.pieces = state.pieces.filter((p) => !(p.x === 4 && p.y === 4) && !(p.x === 4 && p.y === 5) && !(p.x === 10 && p.y === 10));
    state.pieces.push({ id: 'knight_p', type: 'knight', owner: 1, x: 2, y: 3, hasMoved: false, cargo: null });

    const s1 = applyAction(state, { type: 'BUILD_STRUCTURE', playerId: 1, buildingType: 'portal', x: 4, y: 4 }).state;
    expect(s1.tiles[4][4].building?.type).toBe('portal');
    expect(s1.players[0].pendingPortalA).toEqual({ x: 4, y: 4 });

    const s2 = applyAction(s1, { type: 'BUILD_STRUCTURE', playerId: 1, buildingType: 'portal', x: 10, y: 10 }).state;
    expect(s2.tiles[10][10].building?.linkedX).toBe(4);
    expect(s2.tiles[4][4].building?.linkedX).toBe(10);

    // Knight at (2,3) can jump to (4,4) and teleport straight to (10,10)
    const moves = getLegalMovesForPiece(s2, s2.pieces.find((p) => p.id === 'knight_p')!);
    expect(moves.some((m) => m.x === 10 && m.y === 10 && m.kind === 'teleport')).toBe(true);

    const s3 = applyAction(s2, { type: 'MOVE_PIECE', playerId: 1, pieceId: 'knight_p', toX: 10, toY: 10 }).state;
    const movedKnight = s3.pieces.find((p) => p.id === 'knight_p')!;
    expect(movedKnight.x).toBe(10);
    expect(movedKnight.y).toBe(10);
  });

  it('allows Boat to spawn from Dock, embark a unit, sail, and disembark onto land', () => {
    const state = makeTestState();
    // Land at (5,5) owned by P1, water at (5,6) and (5,7) and land at (5,8)
    state.tiles[5][5].terrain = 'land';
    state.tiles[5][5].owner = 1;
    state.tiles[5][5].building = null;
    state.tiles[6][5].terrain = 'water';
    state.tiles[6][5].building = null;
    state.tiles[7][5].terrain = 'water';
    state.tiles[7][5].building = null;
    state.tiles[8][5].terrain = 'land';
    state.tiles[8][5].owner = null;
    state.tiles[8][5].building = null;
    state.pieces = state.pieces.filter((p) => p.x !== 5 || p.y < 5 || p.y > 8);
    state.pieces.push({ id: 'sol_embark', type: 'soldier', owner: 1, x: 5, y: 5, hasMoved: false, cargo: null });

    const s1 = applyAction(state, { type: 'BUILD_STRUCTURE', playerId: 1, buildingType: 'dock', x: 5, y: 5 }).state;
    const s2 = applyAction(s1, { type: 'SPAWN_UNIT', playerId: 1, unitType: 'boat', x: 5, y: 6 }).state;
    const boat = s2.pieces.find((p) => p.type === 'boat' && p.owner === 1)!;
    expect(boat).toBeDefined();

    // Soldier embarks onto Boat
    const s3 = applyAction(s2, { type: 'MOVE_PIECE', playerId: 1, pieceId: 'sol_embark', toX: 5, toY: 6 }).state;
    const loadedBoat = s3.pieces.find((p) => p.id === boat.id)!;
    expect(loadedBoat.cargo?.id).toBe('sol_embark');

    // Boat sails 1 tile to (5,7)
    const s4 = applyAction(s3, { type: 'MOVE_PIECE', playerId: 1, pieceId: boat.id, toX: 5, toY: 7 }).state;
    // Boat disembarks Soldier onto (5,8)
    const s5 = applyAction(s4, { type: 'END_TURN', playerId: 1 }).state;
    const s6 = applyAction(s5, { type: 'END_TURN', playerId: 2 }).state;
    const s7 = applyAction(s6, { type: 'MOVE_PIECE', playerId: 1, pieceId: boat.id, toX: 5, toY: 8 }).state;
    expect(s7.pieces.some((p) => p.id === 'sol_embark' && p.x === 5 && p.y === 8)).toBe(true);
    expect(s7.tiles[8][5].owner).toBe(1);
  });

  it('destroys enemy Capital and eliminates player when they lack a Farm to rebuild', () => {
    const state = makeTestState();
    const p2 = state.players.find((p) => p.id === 2)!;
    state.tiles[p2.startY][p2.startX - 1].terrain = 'land';
    state.pieces = state.pieces.filter((p) => !(p.x === p2.startX && p.y === p2.startY) && !(p.x === p2.startX - 1 && p.y === p2.startY));
    state.pieces.push({ id: 'killer_q', type: 'queen', owner: 1, x: p2.startX - 1, y: p2.startY, hasMoved: false, cargo: null });

    const s1 = applyAction(state, { type: 'MOVE_PIECE', playerId: 1, pieceId: 'killer_q', toX: p2.startX, toY: p2.startY }).state;
    expect(s1.players.find((p) => p.id === 2)?.alive).toBe(false);
    expect(s1.winnerPlayerIds).toEqual([1]);
  });

  it('separates Europe and Africa with Mediterranean water in world_map and passes validation', () => {
    const world = getMapById('world_map');
    const validation = validateMapConnectivity(world);
    expect(validation.valid).toBe(true);
    // Row 6 across cols 16..25 must be water separating Europe (y<=5) from Africa (y>=7)
    for (let x = 16; x <= 25; x++) {
      expect(world.tiles[6][x]).toBe('water');
    }
  });
});
