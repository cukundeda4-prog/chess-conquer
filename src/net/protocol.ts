import { APP_CONFIG } from '../config';
import type { GameAction, GameSetupConfig, GameState, MapDefinition } from '../engine/types';

export const PROTOCOL_VERSION = 1;

export interface LobbyPeerSlot {
  slotId: number;
  playerToken: string | null;
  peerId: string | null;
  name: string;
  colorId: string;
  team: number;
  kind: 'human' | 'ai' | 'empty' | 'closed';
  aiDifficulty: 'easy' | 'medium' | 'hard';
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  isHost: boolean;
}

export interface LobbyState {
  roomCode: string;
  setup: GameSetupConfig;
  customMap: MapDefinition | null;
  slots: LobbyPeerSlot[];
  started: boolean;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  colorId: string;
  text: string;
  isEmote?: boolean;
  timestamp: number;
}

export interface PlanningArrow {
  id: string;
  playerId: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
}

export type NetMessage =
  | {
      version: number;
      type: 'JOIN_REQUEST';
      playerToken: string;
      name: string;
    }
  | {
      version: number;
      type: 'JOIN_ACCEPTED';
      assignedSlotId: number;
      lobby: LobbyState;
      gameState: GameState | null;
      chat: ChatMessage[];
    }
  | {
      version: number;
      type: 'JOIN_REJECTED';
      reason: string;
    }
  | {
      version: number;
      type: 'LOBBY_UPDATE';
      lobby: LobbyState;
    }
  | {
      version: number;
      type: 'LOBBY_PLAYER_ACTION';
      playerToken: string;
      action:
        | { kind: 'toggle_ready' }
        | { kind: 'set_color'; colorId: string }
        | { kind: 'set_name'; name: string };
    }
  | {
      version: number;
      type: 'GAME_STARTED';
      gameState: GameState;
      lobby: LobbyState;
    }
  | {
      version: number;
      type: 'ACTION_INTENT';
      playerToken: string;
      action: GameAction;
    }
  | {
      version: number;
      type: 'STATE_SYNC';
      gameState: GameState;
    }
  | {
      version: number;
      type: 'ACTION_REJECTED';
      reason: string;
    }
  | {
      version: number;
      type: 'CHAT_SEND';
      senderName: string;
      colorId: string;
      text: string;
      isEmote?: boolean;
    }
  | {
      version: number;
      type: 'CHAT_BROADCAST';
      message: ChatMessage;
    }
  | {
      version: number;
      type: 'ARROW_SYNC';
      playerId: number;
      arrows: PlanningArrow[];
    }
  | {
      version: number;
      type: 'PING';
      sentAt: number;
    }
  | {
      version: number;
      type: 'PONG';
      sentAt: number;
    };

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function roomCodeToPeerId(code: string): string {
  return `chessconquer-${code.trim().toUpperCase()}`;
}

export function getOrCreatePlayerToken(): string {
  if (typeof window === 'undefined') return `tok_${Math.random().toString(36).slice(2, 10)}`;
  const key = 'chess2_player_token_v1';
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const token = `tok_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
  window.localStorage.setItem(key, token);
  return token;
}

export function buildPeerOptions() {
  const cfg = APP_CONFIG.net;
  const config: RTCConfiguration = {
    iceServers: cfg.iceServers,
    iceCandidatePoolSize: 4,
  };
  if (cfg.peerHost) {
    return {
      host: cfg.peerHost,
      port: cfg.peerPort,
      path: cfg.peerPath,
      secure: cfg.peerSecure,
      pingInterval: 5000,
      debug: 1,
      config,
    };
  }
  return {
    pingInterval: 5000,
    debug: 1,
    config,
  };
}
