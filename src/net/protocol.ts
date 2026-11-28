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
    }
  | {
      version: number;
      type: 'CHUNK';
      chunkId: string;
      index: number;
      total: number;
      data: string;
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

const MAX_CHUNK_PAYLOAD_BYTES = 11_000;
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (utf8Encoder) return utf8Encoder.encode(str).byteLength;
  return str.length * 2;
}

/**
 * PeerJS `serialization: 'json'` enforces a strict 16,300-byte `chunkedMTU` per DataChannel.send().
 * Large payloads such as GAME_STARTED and STATE_SYNC (35KB–120KB+) are split into safe <12KB
 * CHUNK frames so desktop and mobile WebRTC DataChannels never reject or drop them.
 */
export function encodeNetMessages(msg: NetMessage, maxFrameBytes = MAX_CHUNK_PAYLOAD_BYTES): NetMessage[] {
  const raw = JSON.stringify(msg);
  if (utf8ByteLength(raw) < maxFrameBytes) {
    return [msg];
  }

  const chunkId = `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const slices: string[] = [];
  let cursor = 0;
  // Target conservative slice size, shrinking dynamically if JSON escaping or UTF-8 expands it.
  const initialChars = Math.max(1000, Math.floor(maxFrameBytes * 0.55));

  while (cursor < raw.length) {
    let take = Math.min(initialChars, raw.length - cursor);
    let piece = raw.slice(cursor, cursor + take);
    while (take > 256) {
      const probe = JSON.stringify({
        version: PROTOCOL_VERSION,
        type: 'CHUNK',
        chunkId,
        index: slices.length,
        total: 999,
        data: piece,
      });
      if (utf8ByteLength(probe) <= maxFrameBytes) break;
      take = Math.floor(take * 0.65);
      piece = raw.slice(cursor, cursor + take);
    }
    slices.push(piece);
    cursor += take;
  }

  const total = slices.length;
  return slices.map((data, index) => ({
    version: PROTOCOL_VERSION,
    type: 'CHUNK' as const,
    chunkId,
    index,
    total,
    data,
  }));
}

export class ChunkAssembler {
  private pending = new Map<
    string,
    { parts: (string | undefined)[]; received: number; total: number; createdAt: number }
  >();

  feed(msg: NetMessage): NetMessage | null {
    if (msg.type !== 'CHUNK') return msg;
    if (msg.total <= 0 || msg.index < 0 || msg.index >= msg.total) return null;

    const now = Date.now();
    for (const [id, entry] of this.pending.entries()) {
      if (now - entry.createdAt > 30_000) {
        this.pending.delete(id);
      }
    }

    let entry = this.pending.get(msg.chunkId);
    if (!entry) {
      entry = {
        parts: new Array<string | undefined>(msg.total),
        received: 0,
        total: msg.total,
        createdAt: now,
      };
      this.pending.set(msg.chunkId, entry);
    }

    if (entry.parts[msg.index] === undefined) {
      entry.parts[msg.index] = msg.data;
      entry.received += 1;
    }

    if (entry.received < entry.total) {
      return null;
    }

    this.pending.delete(msg.chunkId);
    try {
      const parsed = JSON.parse(entry.parts.join('')) as NetMessage;
      if (!parsed || parsed.version !== PROTOCOL_VERSION) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  clear(): void {
    this.pending.clear();
  }
}
