import { describe, expect, it } from 'vitest';
import { applyAction, getActivePlayer } from '../engine/rules';
import { createDefaultSetup, createGameState } from '../engine/state';
import { ChunkAssembler, encodeNetMessages, PROTOCOL_VERSION, type LobbyState, type NetMessage } from './protocol';

describe('net/protocol chunking & PeerJS MTU compliance', () => {
  it('keeps small lobby/ping messages unchunked in a single frame', () => {
    const msg: NetMessage = {
      version: PROTOCOL_VERSION,
      type: 'PING',
      sentAt: 123456,
    };
    const frames = encodeNetMessages(msg);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toEqual(msg);

    const assembler = new ChunkAssembler();
    expect(assembler.feed(frames[0])).toEqual(msg);
  });

  it('splits large GAME_STARTED payloads (duel_island & world_map) under PeerJS 16.3KB MTU and reassembles identically', () => {
    const encoder = new TextEncoder();

    for (const mapId of ['duel_island', 'world_map'] as const) {
      const setup = createDefaultSetup(mapId);
      setup.slots[0].name = '👑 Afko Host';
      setup.slots[1].name = '📱 Mobile Commander 🔥';
      const gameState = createGameState(setup);

      const lobby: LobbyState = {
        roomCode: 'ABC23',
        setup,
        customMap: null,
        slots: setup.slots.map((s, idx) => ({
          slotId: s.id,
          playerToken: idx < 2 ? `tok_${idx}` : null,
          peerId: idx === 1 ? 'peer_mobile' : null,
          name: s.name,
          colorId: s.colorId,
          team: s.team,
          kind: idx < 2 ? 'human' : 'closed',
          aiDifficulty: s.aiDifficulty,
          ready: true,
          connected: idx < 2,
          disconnectedAt: null,
          isHost: idx === 0,
        })),
        started: true,
      };

      const msg: NetMessage = {
        version: PROTOCOL_VERSION,
        type: 'GAME_STARTED',
        gameState,
        lobby,
      };

      const rawBytes = encoder.encode(JSON.stringify(msg)).byteLength;
      expect(rawBytes).toBeGreaterThan(16_300);

      const frames = encodeNetMessages(msg);
      expect(frames.length).toBeGreaterThan(1);

      for (const frame of frames) {
        const frameBytes = encoder.encode(JSON.stringify(frame)).byteLength;
        expect(frameBytes).toBeLessThan(16_300);
      }

      // Feed in reverse/out-of-order to verify index-based reassembly
      const assembler = new ChunkAssembler();
      let output: NetMessage | null = null;
      for (const frame of [...frames].reverse()) {
        const res = assembler.feed(frame);
        if (res) output = res;
      }

      expect(output).toEqual(msg);
    }
  });

  it('chunks late-game STATE_SYNC payloads with long actionLog safely under 16.3KB MTU', () => {
    const encoder = new TextEncoder();
    const setup = createDefaultSetup('world_map');
    let st = createGameState(setup);

    // Simulate 12 turns to grow actionLog & statsHistory
    for (let i = 0; i < 12; i++) {
      const activeId = getActivePlayer(st).id;
      const next = applyAction(st, { type: 'END_TURN', playerId: activeId });
      if (!next.error) st = next.state;
    }

    const msg: NetMessage = {
      version: PROTOCOL_VERSION,
      type: 'STATE_SYNC',
      gameState: st,
    };

    const frames = encodeNetMessages(msg);
    expect(frames.length).toBeGreaterThan(3);

    const assembler = new ChunkAssembler();
    let reassembled: NetMessage | null = null;
    for (const frame of frames) {
      expect(encoder.encode(JSON.stringify(frame)).byteLength).toBeLessThan(16_300);
      const res = assembler.feed(frame);
      if (res) reassembled = res;
    }
    expect(reassembled).toEqual(msg);
  });
});
