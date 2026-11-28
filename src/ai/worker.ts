import { chooseBestAiAction } from './eval';
import type { AiDifficulty, GameAction, GameState } from '../engine/types';

export interface AiWorkerRequest {
  requestId: number;
  state: GameState;
  playerId: number;
  difficulty: AiDifficulty;
}

export interface AiWorkerResponse {
  requestId: number;
  action: GameAction;
}

self.onmessage = (event: MessageEvent<AiWorkerRequest>) => {
  const { requestId, state, playerId, difficulty } = event.data;
  const action = chooseBestAiAction(state, playerId, difficulty);
  const response: AiWorkerResponse = { requestId, action };
  self.postMessage(response);
};
