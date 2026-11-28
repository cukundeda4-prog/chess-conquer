import Peer, { type DataConnection } from 'peerjs';
import type { GameAction, GameState } from '../engine/types';
import {
  buildPeerOptions,
  ChunkAssembler,
  encodeNetMessages,
  PROTOCOL_VERSION,
  roomCodeToPeerId,
  type ChatMessage,
  type LobbyState,
  type NetMessage,
  type PlanningArrow,
} from './protocol';

export interface ClientCallbacks {
  onConnected: (slotId: number, lobby: LobbyState, gameState: GameState | null, chat: ChatMessage[]) => void;
  onLobbyChange: (lobby: LobbyState) => void;
  onGameStateChange: (state: GameState) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onAlliedArrows: (playerId: number, arrows: PlanningArrow[]) => void;
  onActionRejected: (reason: string) => void;
  onPingUpdate: (pingMs: number) => void;
  onError: (message: string) => void;
  onDisconnected: () => void;
}

export class MultiplayerClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private pingTimer: number | null = null;
  private roomCode: string;
  private playerToken: string;
  private playerName: string;
  private callbacks: ClientCallbacks;

  constructor(roomCode: string, playerToken: string, playerName: string, callbacks: ClientCallbacks) {
    this.roomCode = roomCode.trim().toUpperCase();
    this.playerToken = playerToken;
    this.playerName = playerName;
    this.callbacks = callbacks;
  }

  private connectTimer: number | null = null;
  private assembler = new ChunkAssembler();

  connect(): void {
    if (!/^[A-Z0-9]{5}$/.test(this.roomCode)) {
      this.callbacks.onError('Invalid room code. Codes are 5 characters (e.g., ABC23).');
      return;
    }

    this.assembler.clear();
    const peer = new Peer(buildPeerOptions());
    this.peer = peer;

    peer.on('disconnected', () => {
      if (!peer.destroyed && this.peer === peer) {
        try {
          peer.reconnect();
        } catch {
          // Ignore transient reconnect error; active WebRTC DataChannel can persist
        }
      }
    });

    peer.on('open', () => {
      if (peer.destroyed || this.peer !== peer) return;
      const hostPeerId = roomCodeToPeerId(this.roomCode);
      const conn = peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
      this.conn = conn;

      this.connectTimer = window.setTimeout(() => {
        if (!conn.open) {
          this.callbacks.onError(`Could not reach room "${this.roomCode}". Check the code or host status.`);
        }
      }, 15_000);

      conn.on('open', () => {
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.send({
          version: PROTOCOL_VERSION,
          type: 'JOIN_REQUEST',
          playerToken: this.playerToken,
          name: this.playerName,
        });
        this.pingTimer = window.setInterval(() => {
          this.send({ version: PROTOCOL_VERSION, type: 'PING', sentAt: Date.now() });
        }, 3000);
      });

      conn.on('data', (raw) => {
        const msg = raw as NetMessage;
        if (!msg || msg.version !== PROTOCOL_VERSION) return;
        const assembled = this.assembler.feed(msg);
        if (!assembled) return;
        this.handleMessage(assembled);
      });

      conn.on('close', () => {
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.callbacks.onDisconnected();
      });

      conn.on('error', (err) => {
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.callbacks.onError(err.message || 'Connection failed.');
      });
    });

    peer.on('error', (err) => {
      if (this.connectTimer !== null) {
        window.clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (err.type === 'peer-unavailable') {
        this.callbacks.onError(`Room "${this.roomCode}" was not found.`);
      } else {
        this.callbacks.onError(err.message || 'PeerJS error.');
      }
    });
  }

  destroy(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.assembler.clear();
    this.conn?.close();
    this.peer?.destroy();
    this.conn = null;
    this.peer = null;
  }

  private handleMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'JOIN_ACCEPTED':
        this.callbacks.onConnected(msg.assignedSlotId, msg.lobby, msg.gameState, msg.chat);
        break;
      case 'JOIN_REJECTED':
        this.callbacks.onError(msg.reason);
        break;
      case 'LOBBY_UPDATE':
        this.callbacks.onLobbyChange(msg.lobby);
        break;
      case 'GAME_STARTED':
        this.callbacks.onLobbyChange(msg.lobby);
        this.callbacks.onGameStateChange(msg.gameState);
        break;
      case 'STATE_SYNC':
        this.callbacks.onGameStateChange(msg.gameState);
        break;
      case 'ACTION_REJECTED':
        this.callbacks.onActionRejected(msg.reason);
        break;
      case 'CHAT_BROADCAST':
        this.callbacks.onChatMessage(msg.message);
        break;
      case 'ARROW_SYNC':
        this.callbacks.onAlliedArrows(msg.playerId, msg.arrows);
        break;
      case 'PONG':
        this.callbacks.onPingUpdate(Math.max(1, Date.now() - msg.sentAt));
        break;
    }
  }

  sendActionIntent(action: GameAction): void {
    this.send({
      version: PROTOCOL_VERSION,
      type: 'ACTION_INTENT',
      playerToken: this.playerToken,
      action,
    });
  }

  sendLobbyAction(action: { kind: 'toggle_ready' } | { kind: 'set_color'; colorId: string } | { kind: 'set_name'; name: string }): void {
    this.send({
      version: PROTOCOL_VERSION,
      type: 'LOBBY_PLAYER_ACTION',
      playerToken: this.playerToken,
      action,
    });
  }

  sendChat(senderName: string, colorId: string, text: string, isEmote = false): void {
    this.send({
      version: PROTOCOL_VERSION,
      type: 'CHAT_SEND',
      senderName,
      colorId,
      text,
      isEmote,
    });
  }

  sendArrows(playerId: number, arrows: PlanningArrow[]): void {
    this.send({
      version: PROTOCOL_VERSION,
      type: 'ARROW_SYNC',
      playerId,
      arrows,
    });
  }

  private send(msg: NetMessage): void {
    if (this.conn?.open) {
      for (const frame of encodeNetMessages(msg)) {
        this.conn.send(frame);
      }
    }
  }
}
