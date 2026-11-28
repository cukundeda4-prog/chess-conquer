import Peer, { type DataConnection } from 'peerjs';
import { PLAYER_COLORS } from '../engine/config';
import { areAllied } from '../engine/diplomacy';
import { applyAction, getActivePlayer } from '../engine/rules';
import { createGameState } from '../engine/state';
import type { GameAction, GameSetupConfig, GameState, MapDefinition } from '../engine/types';
import {
  buildPeerOptions,
  ChunkAssembler,
  encodeNetMessages,
  generateRoomCode,
  PROTOCOL_VERSION,
  roomCodeToPeerId,
  type ChatMessage,
  type LobbyPeerSlot,
  type LobbyState,
  type NetMessage,
  type PlanningArrow,
} from './protocol';

export interface HostCallbacks {
  onLobbyChange: (lobby: LobbyState) => void;
  onGameStateChange: (state: GameState) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onAlliedArrows: (playerId: number, arrows: PlanningArrow[]) => void;
  onStatusChange: (status: 'connecting' | 'ready' | 'error', error?: string) => void;
}

const RECONNECT_GRACE_MS = 60_000;

export class MultiplayerHost {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private tokenToConn = new Map<string, string>();
  private lobby: LobbyState;
  private gameState: GameState | null = null;
  private chat: ChatMessage[] = [];
  private callbacks: HostCallbacks;
  private reconnectCheckTimer: number | null = null;
  private assembler = new ChunkAssembler();

  constructor(
    hostName: string,
    hostToken: string,
    initialSetup: GameSetupConfig,
    customMap: MapDefinition | null,
    callbacks: HostCallbacks
  ) {
    this.callbacks = callbacks;
    const roomCode = generateRoomCode();
    const slots: LobbyPeerSlot[] = initialSetup.slots.map((s, idx) => {
      if (idx === 0) {
        return {
          slotId: s.id,
          playerToken: hostToken,
          peerId: null,
          name: hostName || 'Host',
          colorId: s.colorId,
          team: s.team,
          kind: 'human',
          aiDifficulty: s.aiDifficulty,
          ready: true,
          connected: true,
          disconnectedAt: null,
          isHost: true,
        };
      }
      if (idx === 1) {
        return {
          slotId: s.id,
          playerToken: null,
          peerId: null,
          name: 'Open Slot',
          colorId: s.colorId,
          team: s.team,
          kind: 'empty',
          aiDifficulty: s.aiDifficulty,
          ready: false,
          connected: false,
          disconnectedAt: null,
          isHost: false,
        };
      }
      return {
        slotId: s.id,
        playerToken: null,
        peerId: null,
        name: s.name,
        colorId: s.colorId,
        team: s.team,
        kind: s.slotType === 'ai' ? 'ai' : 'closed',
        aiDifficulty: s.aiDifficulty,
        ready: s.slotType === 'ai',
        connected: false,
        disconnectedAt: null,
        isHost: false,
      };
    });

    this.lobby = {
      roomCode,
      setup: structuredClone(initialSetup),
      customMap,
      slots,
      started: false,
    };
  }

  getRoomCode(): string {
    return this.lobby.roomCode;
  }

  getLobby(): LobbyState {
    return this.lobby;
  }

  private hostStartRetries = 0;

  start(): void {
    this.callbacks.onStatusChange('connecting');
    this.openPeer();
    if (this.reconnectCheckTimer === null) {
      this.reconnectCheckTimer = window.setInterval(() => this.checkDisconnectTimeouts(), 5000);
    }
  }

  private openPeer(): void {
    const peerId = roomCodeToPeerId(this.lobby.roomCode);
    const peer = new Peer(peerId, buildPeerOptions());
    this.peer = peer;

    peer.on('open', () => {
      this.callbacks.onStatusChange('ready');
      this.callbacks.onLobbyChange(structuredClone(this.lobby));
    });

    peer.on('disconnected', () => {
      if (!peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // Ignore transient reconnect error; existing WebRTC DataChannels remain open
        }
      }
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id' && this.hostStartRetries < 3 && !this.lobby.started) {
        this.hostStartRetries++;
        this.lobby.roomCode = generateRoomCode();
        peer.destroy();
        this.openPeer();
        return;
      }
      this.callbacks.onStatusChange('error', err.message || 'PeerJS host error');
    });

    peer.on('connection', (conn) => {
      this.handleConnection(conn);
    });
  }

  destroy(): void {
    if (this.reconnectCheckTimer !== null) {
      window.clearInterval(this.reconnectCheckTimer);
      this.reconnectCheckTimer = null;
    }
    for (const conn of this.connections.values()) {
      conn.close();
    }
    this.connections.clear();
    this.assembler.clear();
    this.peer?.destroy();
    this.peer = null;
  }

  private handleConnection(conn: DataConnection): void {
    this.connections.set(conn.peer, conn);

    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (!msg || msg.version !== PROTOCOL_VERSION) return;
      const assembled = this.assembler.feed(msg);
      if (!assembled) return;
      this.handleMessage(conn, assembled);
    });

    conn.on('error', () => {
      // Only remove dead connections on 'close' so transient errors never drop active clients.
      if (!conn.open && this.connections.get(conn.peer) === conn) {
        this.connections.delete(conn.peer);
      }
    });

    conn.on('close', () => {
      if (this.connections.get(conn.peer) === conn) {
        this.connections.delete(conn.peer);
      } else {
        return;
      }
      for (const slot of this.lobby.slots) {
        if (slot.peerId === conn.peer) {
          slot.connected = false;
          slot.disconnectedAt = Date.now();
        }
      }
      this.broadcastLobby();
    });
  }

  private handleMessage(conn: DataConnection, msg: NetMessage): void {
    switch (msg.type) {
      case 'PING': {
        this.sendTo(conn, { version: PROTOCOL_VERSION, type: 'PONG', sentAt: msg.sentAt });
        break;
      }

      case 'JOIN_REQUEST': {
        // Reconnect existing slot by token
        let slot = this.lobby.slots.find((s) => s.playerToken === msg.playerToken);
        if (slot) {
          slot.peerId = conn.peer;
          slot.connected = true;
          slot.disconnectedAt = null;
          this.tokenToConn.set(msg.playerToken, conn.peer);
          this.sendTo(conn, {
            version: PROTOCOL_VERSION,
            type: 'JOIN_ACCEPTED',
            assignedSlotId: slot.slotId,
            lobby: this.lobby,
            gameState: this.gameState,
            chat: this.chat.slice(-40),
          });
          this.broadcastLobby();
          return;
        }

        if (this.lobby.started) {
          this.sendTo(conn, {
            version: PROTOCOL_VERSION,
            type: 'JOIN_REJECTED',
            reason: 'Game already in progress.',
          });
          return;
        }

        const humanCount = this.lobby.slots.filter((s) => s.kind === 'human').length;
        if (humanCount >= 4) {
          this.sendTo(conn, {
            version: PROTOCOL_VERSION,
            type: 'JOIN_REJECTED',
            reason: 'Room already has the maximum of 4 human players.',
          });
          return;
        }

        slot = this.lobby.slots.find((s) => s.kind === 'empty') ?? this.lobby.slots.find((s) => s.kind === 'closed');
        if (!slot) {
          this.sendTo(conn, {
            version: PROTOCOL_VERSION,
            type: 'JOIN_REJECTED',
            reason: 'Room is full.',
          });
          return;
        }

        slot.kind = 'human';
        slot.playerToken = msg.playerToken;
        slot.peerId = conn.peer;
        slot.name = msg.name.trim().slice(0, 18) || `Player ${slot.slotId}`;
        slot.connected = true;
        slot.disconnectedAt = null;
        slot.ready = false;
        this.tokenToConn.set(msg.playerToken, conn.peer);

        this.sendTo(conn, {
          version: PROTOCOL_VERSION,
          type: 'JOIN_ACCEPTED',
          assignedSlotId: slot.slotId,
          lobby: this.lobby,
          gameState: this.gameState,
          chat: this.chat.slice(-40),
        });
        this.broadcastLobby();
        break;
      }

      case 'LOBBY_PLAYER_ACTION': {
        if (this.lobby.started) return;
        const slot = this.lobby.slots.find((s) => s.playerToken === msg.playerToken);
        if (!slot) return;
        if (msg.action.kind === 'toggle_ready') {
          slot.ready = !slot.ready;
        } else if (msg.action.kind === 'set_color') {
          const nextColor = msg.action.colorId;
          const taken = this.lobby.slots.some(
            (s) => s.slotId !== slot.slotId && (s.kind === 'human' || s.kind === 'ai') && s.colorId === nextColor
          );
          if (!taken) slot.colorId = nextColor;
        } else if (msg.action.kind === 'set_name') {
          slot.name = msg.action.name.trim().slice(0, 18) || slot.name;
        }
        this.broadcastLobby();
        break;
      }

      case 'ACTION_INTENT': {
        if (!this.gameState) return;
        const slot = this.lobby.slots.find((s) => s.playerToken === msg.playerToken);
        if (!slot || slot.slotId !== msg.action.playerId) {
          this.sendTo(conn, {
            version: PROTOCOL_VERSION,
            type: 'ACTION_REJECTED',
            reason: 'Not authorized for this player slot.',
          });
          return;
        }
        this.applyAuthoritativeAction(msg.action, conn);
        break;
      }

      case 'CHAT_SEND': {
        const message: ChatMessage = {
          id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderName: msg.senderName,
          colorId: msg.colorId,
          text: msg.text.slice(0, 160),
          isEmote: msg.isEmote,
          timestamp: Date.now(),
        };
        this.chat.push(message);
        this.callbacks.onChatMessage(message);
        this.broadcast({ version: PROTOCOL_VERSION, type: 'CHAT_BROADCAST', message });
        break;
      }

      case 'ARROW_SYNC': {
        if (!this.gameState) return;
        this.callbacks.onAlliedArrows(msg.playerId, msg.arrows);
        for (const slot of this.lobby.slots) {
          if (slot.kind === 'human' && slot.peerId && slot.slotId !== msg.playerId) {
            if (areAllied(this.gameState, slot.slotId, msg.playerId)) {
              const c = this.connections.get(slot.peerId);
              if (c) this.sendTo(c, msg);
            }
          }
        }
        break;
      }
    }
  }

  private checkDisconnectTimeouts(): void {
    const now = Date.now();
    let changed = false;
    for (const slot of this.lobby.slots) {
      if (slot.kind === 'human' && !slot.connected && !slot.isHost && slot.disconnectedAt) {
        if (now - slot.disconnectedAt >= RECONNECT_GRACE_MS) {
          // Convert dropped player to AI bot so game continues!
          slot.kind = 'ai';
          slot.aiDifficulty = 'medium';
          slot.playerToken = null;
          slot.peerId = null;
          slot.disconnectedAt = null;
          slot.name = `${slot.name} (AI)`;
          if (this.gameState) {
            const p = this.gameState.players.find((pl) => pl.id === slot.slotId);
            if (p) {
              p.slotType = 'ai';
              p.aiDifficulty = 'medium';
              p.name = slot.name;
            }
          }
          changed = true;
        }
      }
    }
    if (changed) {
      this.broadcastLobby();
      if (this.gameState) {
        this.broadcast({ version: PROTOCOL_VERSION, type: 'STATE_SYNC', gameState: this.gameState });
        this.callbacks.onGameStateChange(this.gameState);
      }
    }
  }

  updateSetup(setup: GameSetupConfig, customMap: MapDefinition | null): void {
    if (this.lobby.started) return;
    this.lobby.setup = structuredClone(setup);
    this.lobby.customMap = customMap;
    this.broadcastLobby();
  }

  setSlotMode(slotId: number, kind: 'ai' | 'empty' | 'closed', aiDifficulty: 'easy' | 'medium' | 'hard' = 'medium'): void {
    if (this.lobby.started) return;
    const slot = this.lobby.slots.find((s) => s.slotId === slotId);
    if (!slot || slot.isHost) return;
    if (slot.peerId) {
      const conn = this.connections.get(slot.peerId);
      conn?.close();
    }
    slot.kind = kind;
    slot.aiDifficulty = aiDifficulty;
    slot.playerToken = null;
    slot.peerId = null;
    slot.connected = false;
    slot.ready = kind === 'ai';
    slot.name = kind === 'ai' ? `Bot ${slotId}` : kind === 'empty' ? 'Open Slot' : 'Closed';
    this.broadcastLobby();
  }

  setSlotColor(slotId: number, colorId: string): void {
    const slot = this.lobby.slots.find((s) => s.slotId === slotId);
    if (!slot) return;
    const used = this.lobby.slots.some(
      (s) => s.slotId !== slotId && (s.kind === 'human' || s.kind === 'ai') && s.colorId === colorId
    );
    if (used) {
      const fallback = PLAYER_COLORS.find(
        (c) => !this.lobby.slots.some((s) => (s.kind === 'human' || s.kind === 'ai') && s.colorId === c.id)
      );
      if (!fallback) return;
    }
    slot.colorId = colorId;
    this.broadcastLobby();
  }

  startMatch(): GameState | null {
    const activeSlots = this.lobby.slots.filter((s) => s.kind === 'human' || s.kind === 'ai');
    if (activeSlots.length < 2) return null;

    const setup = structuredClone(this.lobby.setup);
    setup.slots = this.lobby.slots.map((s) => ({
      id: s.slotId,
      name: s.name,
      slotType: s.kind === 'human' ? 'human' : s.kind === 'ai' ? 'ai' : 'closed',
      aiDifficulty: s.aiDifficulty,
      colorId: s.colorId,
      team: s.team,
    }));

    const customMaps = this.lobby.customMap ? [this.lobby.customMap] : [];
    const state = createGameState(setup, customMaps);
    this.lobby.started = true;
    this.gameState = state;

    this.broadcast({
      version: PROTOCOL_VERSION,
      type: 'GAME_STARTED',
      gameState: state,
      lobby: this.lobby,
    });
    this.callbacks.onLobbyChange(structuredClone(this.lobby));
    this.callbacks.onGameStateChange(state);
    return state;
  }

  applyAuthoritativeAction(action: GameAction, sourceConn?: DataConnection): boolean {
    if (!this.gameState) return false;
    const active = getActivePlayer(this.gameState);
    if (!active || active.id !== action.playerId) {
      if (sourceConn) {
        this.sendTo(sourceConn, {
          version: PROTOCOL_VERSION,
          type: 'ACTION_REJECTED',
          reason: 'Not your turn.',
        });
      }
      return false;
    }

    const res = applyAction(this.gameState, action);
    if (res.error) {
      if (sourceConn) {
        this.sendTo(sourceConn, {
          version: PROTOCOL_VERSION,
          type: 'ACTION_REJECTED',
          reason: res.error,
        });
      }
      return false;
    }

    this.gameState = res.state;
    this.callbacks.onGameStateChange(this.gameState);
    this.broadcast({
      version: PROTOCOL_VERSION,
      type: 'STATE_SYNC',
      gameState: this.gameState,
    });
    return true;
  }

  sendChat(senderName: string, colorId: string, text: string, isEmote = false): void {
    const message: ChatMessage = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderName,
      colorId,
      text: text.slice(0, 160),
      isEmote,
      timestamp: Date.now(),
    };
    this.chat.push(message);
    this.callbacks.onChatMessage(message);
    this.broadcast({ version: PROTOCOL_VERSION, type: 'CHAT_BROADCAST', message });
  }

  sendArrows(playerId: number, arrows: PlanningArrow[]): void {
    if (!this.gameState) return;
    for (const slot of this.lobby.slots) {
      if (slot.kind === 'human' && slot.peerId && slot.slotId !== playerId) {
        if (areAllied(this.gameState, slot.slotId, playerId)) {
          const c = this.connections.get(slot.peerId);
          if (c) {
            this.sendTo(c, { version: PROTOCOL_VERSION, type: 'ARROW_SYNC', playerId, arrows });
          }
        }
      }
    }
  }

  private broadcastLobby(): void {
    this.callbacks.onLobbyChange(structuredClone(this.lobby));
    this.broadcast({ version: PROTOCOL_VERSION, type: 'LOBBY_UPDATE', lobby: this.lobby });
  }

  private broadcast(msg: NetMessage): void {
    const frames = encodeNetMessages(msg);
    for (const conn of this.connections.values()) {
      if (conn.open) {
        for (const frame of frames) conn.send(frame);
      }
    }
  }

  private sendTo(conn: DataConnection, msg: NetMessage): void {
    if (!conn.open) return;
    for (const frame of encodeNetMessages(msg)) {
      conn.send(frame);
    }
  }
}
