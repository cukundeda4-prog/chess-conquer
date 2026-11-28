import type { DiplomacyRelation, GameState, TreatyStatus } from './types';

export function diplomacyKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function getRelation(state: GameState, a: number, b: number): DiplomacyRelation {
  if (a === b) return { status: 'alliance', peaceTurnsLeft: 0 };
  if (a === 0 || b === 0) return { status: 'war', peaceTurnsLeft: 0 };
  const pA = state.players.find((p) => p.id === a);
  const pB = state.players.find((p) => p.id === b);
  if (pA && pB && pA.team > 0 && pA.team === pB.team) {
    return { status: 'alliance', peaceTurnsLeft: 0 };
  }
  return state.diplomacy[diplomacyKey(a, b)] ?? { status: 'war', peaceTurnsLeft: 0 };
}

export function setRelation(
  state: GameState,
  a: number,
  b: number,
  status: TreatyStatus,
  peaceTurnsLeft = 0
): void {
  if (a === b || a === 0 || b === 0) return;
  state.diplomacy[diplomacyKey(a, b)] = { status, peaceTurnsLeft };
}

export function areAllied(state: GameState, a: number, b: number): boolean {
  if (a === b) return true;
  if (a === 0 || b === 0) return false;
  return getRelation(state, a, b).status === 'alliance';
}

export function canCapturePlayer(state: GameState, attackerId: number, defenderId: number): boolean {
  if (attackerId === defenderId) return false;
  if (defenderId === 0) return true; // neutral pieces can always be captured
  const rel = getRelation(state, attackerId, defenderId);
  return rel.status === 'war' || rel.status === 'neutral';
}

export function tickDiplomacyRound(state: GameState): void {
  for (const key of Object.keys(state.diplomacy)) {
    const rel = state.diplomacy[key];
    if (rel.status === 'peace' && rel.peaceTurnsLeft > 0) {
      rel.peaceTurnsLeft -= 1;
      if (rel.peaceTurnsLeft <= 0) {
        rel.status = 'war';
        rel.peaceTurnsLeft = 0;
        const [aStr, bStr] = key.split('-');
        const pA = state.players.find((p) => p.id === Number(aStr));
        const pB = state.players.find((p) => p.id === Number(bStr));
        if (pA && pB) {
          state.logs.push({
            id: `log_${state.nextEntityId++}`,
            round: state.round,
            playerId: pA.id,
            text: `Peace treaty between ${pA.name} and ${pB.name} expired.`,
            kind: 'diplomacy',
          });
        }
      }
    }
  }
}
