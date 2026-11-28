import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, Link2, Play, Users, Wifi, X } from 'lucide-react';
import { PLAYER_COLORS } from '../engine/config';
import { BUILTIN_MAPS, decodeMapCode } from '../engine/maps';
import type { AiDifficulty, GameAction, GameMode, WinConditionType } from '../engine/types';
import { MultiplayerClient } from '../net/client';
import { MultiplayerHost } from '../net/host';
import { getOrCreatePlayerToken, type ChatMessage, type LobbyState, type PlanningArrow } from '../net/protocol';
import { useGameStore } from '../store/useGameStore';
import { GameScreen } from './GameScreen';

export function LobbyScreen() {
  const setup = useGameStore((s) => s.setup);
  const customMaps = useGameStore((s) => s.customMaps);
  const pendingRoomCode = useGameStore((s) => s.pendingRoomCode);
  const setPendingRoomCode = useGameStore((s) => s.setPendingRoomCode);
  const setScreen = useGameStore((s) => s.setScreen);
  const setNetworkGameState = useGameStore((s) => s.setNetworkGameState);
  const setAlliedArrows = useGameStore((s) => s.setAlliedArrows);
  const showToast = useGameStore((s) => s.showToast);
  const screen = useGameStore((s) => s.screen);

  const [playerName, setPlayerName] = useState('Commander');
  const [joinCode, setJoinCode] = useState(pendingRoomCode ?? '');
  const [mode, setMode] = useState<'pick' | 'host' | 'client'>('pick');
  const [statusText, setStatusText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [mySlotId, setMySlotId] = useState<number>(1);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [pastedMapCode, setPastedMapCode] = useState('');

  const mySlotIdRef = useRef<number>(1);
  const hostRef = useRef<MultiplayerHost | null>(null);
  const clientRef = useRef<MultiplayerClient | null>(null);

  const cleanupNet = () => {
    hostRef.current?.destroy();
    hostRef.current = null;
    clientRef.current?.destroy();
    clientRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupNet();
    };
  }, []);

  // Auto-join if ?room=CODE was passed in URL
  useEffect(() => {
    if (pendingRoomCode && mode === 'pick') {
      setJoinCode(pendingRoomCode);
      setPendingRoomCode(null);
      startJoin(pendingRoomCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRoomCode]);

  const startHost = () => {
    cleanupNet();
    setErrorText(null);
    setMode('host');
    setStatusText('Opening PeerJS room…');
    const token = getOrCreatePlayerToken();
    const mapObj = customMaps.find((m) => m.id === setup.mapId) ?? null;

    const host = new MultiplayerHost(playerName, token, setup, mapObj, {
      onLobbyChange: (nextLobby) => setLobby(nextLobby),
      onGameStateChange: (st) => {
        setNetworkGameState(st, 1);
      },
      onChatMessage: (msg) => setChat((prev) => [...prev.slice(-49), msg]),
      onAlliedArrows: (pid, arrs) => setAlliedArrows(pid, arrs),
      onStatusChange: (st, err) => {
        if (st === 'ready') setStatusText('Room ready — waiting for players');
        else if (st === 'error') setErrorText(err ?? 'Failed to open room');
      },
    });
    hostRef.current = host;
    setMySlotId(1);
    mySlotIdRef.current = 1;
    host.start();
  };

  const startJoin = (codeOverride?: string) => {
    const code = (codeOverride ?? joinCode).trim().toUpperCase();
    cleanupNet();
    setErrorText(null);
    setMode('client');
    setStatusText(`Connecting to room ${code}…`);
    const token = getOrCreatePlayerToken();

    const client = new MultiplayerClient(code, token, playerName, {
      onConnected: (slotId, nextLobby, gameState, histChat) => {
        mySlotIdRef.current = slotId;
        setMySlotId(slotId);
        setLobby(nextLobby);
        setChat(histChat);
        setStatusText('Connected to host');
        if (gameState) {
          setNetworkGameState(gameState, slotId);
        }
      },
      onLobbyChange: (nextLobby) => setLobby(nextLobby),
      onGameStateChange: (st) => setNetworkGameState(st, mySlotIdRef.current),
      onChatMessage: (msg) => setChat((prev) => [...prev.slice(-49), msg]),
      onAlliedArrows: (pid, arrs) => setAlliedArrows(pid, arrs),
      onActionRejected: (reason) => showToast(reason),
      onPingUpdate: (ms) => setPingMs(ms),
      onError: (msg) => {
        setErrorText(msg);
        setStatusText('Connection error');
      },
      onDisconnected: () => {
        setErrorText('Disconnected from host. Re-enter the room code within 60s to reclaim your slot.');
      },
    });
    clientRef.current = client;
    client.connect();
  };

  const handleSendChat = (text: string, isEmote = false) => {
    const mySlot = lobby?.slots.find((s) => s.slotId === mySlotId);
    const name = mySlot?.name ?? playerName;
    const colorId = mySlot?.colorId ?? 'yellow';
    if (mode === 'host') hostRef.current?.sendChat(name, colorId, text, isEmote);
    if (mode === 'client') clientRef.current?.sendChat(name, colorId, text, isEmote);
  };

  const handleMpAction = (action: GameAction) => {
    if (mode === 'host') hostRef.current?.applyAuthoritativeAction(action);
    if (mode === 'client') clientRef.current?.sendActionIntent(action);
  };

  const handleMpArrows = (pid: number, arrs: PlanningArrow[]) => {
    if (mode === 'host') hostRef.current?.sendArrows(pid, arrs);
    if (mode === 'client') clientRef.current?.sendArrows(pid, arrs);
  };

  // Once match has started, render GameScreen wired to live host/client callbacks
  if (screen === 'playing' && lobby?.started) {
    return (
      <GameScreen
        onSendMultiplayerAction={handleMpAction}
        onSendMultiplayerArrows={handleMpArrows}
        multiplayerChat={chat}
        onSendChat={handleSendChat}
        pingMs={pingMs}
      />
    );
  }

  const copyCode = () => {
    if (!lobby) return;
    navigator.clipboard?.writeText(lobby.roomCode);
    showToast(`Copied room code ${lobby.roomCode}`);
  };

  const copyInviteLink = () => {
    if (!lobby) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${lobby.roomCode}`;
    navigator.clipboard?.writeText(url);
    showToast('Copied invite link!');
  };

  const allMaps = [...BUILTIN_MAPS, ...customMaps, ...(lobby?.customMap ? [lobby.customMap] : [])];
  const uniqueMaps = allMaps.filter((m, i, arr) => arr.findIndex((x) => x.id === m.id) === i);

  return (
    <div className="w-full h-full overflow-y-auto bg-[#55A9D3] p-4 md:p-8 flex flex-col items-center">
      <div className="cartoon-panel w-full max-w-4xl rounded-3xl p-6 text-[#141414]">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                cleanupNet();
                setScreen('title');
              }}
              className="cartoon-btn rounded-xl bg-white p-2.5"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-3xl">Online Multiplayer</h1>
              <p className="text-xs font-bold text-[#141414]/65">PeerJS WebRTC · Host-Authoritative Star Topology</p>
            </div>
          </div>

          {lobby && (
            <div className="flex items-center gap-2">
              <div className="rounded-xl border-2 border-[#141414] bg-[#FFE066] px-3 py-1.5 font-mono-num font-black text-lg">
                {lobby.roomCode}
              </div>
              <button type="button" onClick={copyCode} className="cartoon-btn rounded-xl bg-white p-2" title="Copy Code">
                <Copy className="w-4 h-4" />
              </button>
              <button type="button" onClick={copyInviteLink} className="cartoon-btn rounded-xl bg-white p-2" title="Copy Link">
                <Link2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {errorText && (
          <div className="mb-4 rounded-xl border-2 border-[#141414] bg-[#FF595E] text-white px-4 py-2.5 font-bold text-sm flex flex-wrap justify-between items-center gap-2">
            <span>{errorText}</span>
            <div className="flex items-center gap-2">
              {mode !== 'pick' && (
                <button
                  type="button"
                  onClick={() => (mode === 'host' ? startHost() : startJoin())}
                  className="rounded-lg border-2 border-[#141414] bg-[#FFD43B] text-[#141414] px-2.5 py-1 text-xs font-extrabold"
                >
                  Retry
                </button>
              )}
              <button type="button" onClick={() => setErrorText(null)} aria-label="Dismiss error">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {mode === 'pick' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border-2 border-[#141414] bg-white p-5 space-y-4">
              <h2 className="font-display text-2xl">Your Name</h2>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                maxLength={18}
                className="w-full rounded-xl border-2 border-[#141414] px-3 py-2 font-bold"
              />
              <button
                type="button"
                onClick={startHost}
                className="cartoon-btn w-full flex items-center justify-center gap-2 rounded-xl bg-[#FFD43B] py-3 font-display text-xl"
              >
                <Users className="w-5 h-5" />
                Host New Room
              </button>
            </div>

            <div className="rounded-2xl border-2 border-[#141414] bg-white p-5 space-y-4">
              <h2 className="font-display text-2xl">Join by Room Code</h2>
              <input
                type="text"
                placeholder="Enter 5-char code (e.g. A7K2Q)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={5}
                className="w-full rounded-xl border-2 border-[#141414] px-3 py-2 font-mono-num font-black text-xl uppercase tracking-widest"
              />
              <button
                type="button"
                onClick={() => startJoin()}
                className="cartoon-btn w-full flex items-center justify-center gap-2 rounded-xl bg-[#8CE94C] py-3 font-display text-xl"
              >
                <Wifi className="w-5 h-5" />
                Join Room
              </button>
            </div>
          </div>
        )}

        {mode !== 'pick' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span>{statusText}</span>
              {pingMs !== null && <span className="font-mono-num">Ping: {pingMs}ms</span>}
            </div>

            {lobby && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Slots */}
                <div className="lg:col-span-7 space-y-2">
                  <div className="font-display text-xl mb-1">Players (up to 4 Humans + AI Bots)</div>
                  {lobby.slots.map((slot) => {
                    const col = PLAYER_COLORS.find((c) => c.id === slot.colorId) ?? PLAYER_COLORS[0];
                    const isMine = slot.slotId === mySlotId;
                    return (
                      <div
                        key={slot.slotId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#141414] bg-white px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-6 h-6 rounded-lg border-2 border-[#141414] flex items-center justify-center font-display text-xs"
                            style={{ backgroundColor: col.ui }}
                          >
                            {slot.slotId}
                          </span>
                          <span className="font-bold text-sm">
                            {slot.name} {slot.isHost ? '(Host)' : ''}
                          </span>
                          {slot.kind === 'human' && (
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded border border-[#141414] ${
                                slot.connected ? 'bg-[#8CE94C]' : 'bg-[#FF922B]'
                              }`}
                            >
                              {slot.connected ? (slot.ready ? 'READY' : 'NOT READY') : 'DROPPED (60s)'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isMine && (
                            <>
                              <select
                                aria-label="My Color"
                                value={slot.colorId}
                                onChange={(e) => {
                                  if (mode === 'host') hostRef.current?.setSlotColor(slot.slotId, e.target.value);
                                  else clientRef.current?.sendLobbyAction({ kind: 'set_color', colorId: e.target.value });
                                }}
                                className="rounded-lg border-2 border-[#141414] text-xs font-bold px-1.5 py-1"
                              >
                                {PLAYER_COLORS.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                              {!slot.isHost && (
                                <button
                                  type="button"
                                  onClick={() => clientRef.current?.sendLobbyAction({ kind: 'toggle_ready' })}
                                  className="cartoon-btn rounded-lg bg-[#FFD43B] px-3 py-1 text-xs font-extrabold"
                                >
                                  {slot.ready ? 'Unready' : 'Ready'}
                                </button>
                              )}
                            </>
                          )}

                          {mode === 'host' && !slot.isHost && (
                            <select
                              aria-label={`Slot ${slot.slotId} role`}
                              value={slot.kind === 'human' ? 'human' : slot.kind}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === 'ai' || v === 'empty' || v === 'closed') {
                                  hostRef.current?.setSlotMode(slot.slotId, v, 'medium' as AiDifficulty);
                                }
                              }}
                              className="rounded-lg border-2 border-[#141414] bg-[#FFFBF0] px-2 py-1 text-xs font-bold"
                            >
                              {slot.kind === 'human' && <option value="human">Human (Kick to change)</option>}
                              <option value="empty">Open Human Slot</option>
                              <option value="ai">AI Bot</option>
                              <option value="closed">Closed</option>
                            </select>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Room Settings & Chat */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="rounded-2xl border-2 border-[#141414] bg-white p-3 space-y-2 text-xs font-bold">
                    <div className="font-display text-base">Match Settings</div>
                    <div>
                      Map:{' '}
                      {mode === 'host' ? (
                        <select
                          value={lobby.setup.mapId}
                          onChange={(e) => {
                            const nextSetup = { ...lobby.setup, mapId: e.target.value };
                            const cmap = uniqueMaps.find((m) => m.id === e.target.value && !m.isBuiltin) ?? null;
                            hostRef.current?.updateSetup(nextSetup, cmap);
                          }}
                          className="rounded border-2 border-[#141414] px-2 py-0.5 font-bold"
                        >
                          {uniqueMaps.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{uniqueMaps.find((m) => m.id === lobby.setup.mapId)?.name ?? lobby.setup.mapId}</span>
                      )}
                    </div>
                    {mode === 'host' && (
                      <div className="flex gap-1">
                        <input
                          type="text"
                          placeholder="Paste shared map code…"
                          value={pastedMapCode}
                          onChange={(e) => setPastedMapCode(e.target.value)}
                          className="flex-1 rounded border-2 border-[#141414] px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const decoded = decodeMapCode(pastedMapCode);
                            if (!decoded) {
                              showToast('Invalid map code.');
                              return;
                            }
                            const nextSetup = { ...lobby.setup, mapId: decoded.id };
                            hostRef.current?.updateSetup(nextSetup, decoded);
                            setPastedMapCode('');
                            showToast(`Loaded "${decoded.name}"!`);
                          }}
                          className="cartoon-btn rounded bg-[#FFD43B] px-2 py-1 font-extrabold"
                        >
                          Load
                        </button>
                      </div>
                    )}
                    <div>
                      Mode:{' '}
                      {mode === 'host' ? (
                        <select
                          value={lobby.setup.mode}
                          onChange={(e) =>
                            hostRef.current?.updateSetup(
                              { ...lobby.setup, mode: e.target.value as GameMode },
                              lobby.customMap
                            )
                          }
                          className="rounded border-2 border-[#141414] px-2 py-0.5 font-bold"
                        >
                          <option value="classic">Classic</option>
                          <option value="advanced">Advanced</option>
                          <option value="chaos">Chaos</option>
                        </select>
                      ) : (
                        <span className="capitalize">{lobby.setup.mode}</span>
                      )}
                      {' · '}Win:{' '}
                      {mode === 'host' ? (
                        <select
                          value={lobby.setup.winCondition}
                          onChange={(e) =>
                            hostRef.current?.updateSetup(
                              { ...lobby.setup, winCondition: e.target.value as WinConditionType },
                              lobby.customMap
                            )
                          }
                          className="rounded border-2 border-[#141414] px-2 py-0.5 font-bold"
                        >
                          <option value="last_standing">Last Standing</option>
                          <option value="domination">Domination</option>
                          <option value="gold">Gold</option>
                        </select>
                      ) : (
                        <span>{lobby.setup.winCondition}</span>
                      )}
                    </div>

                    {mode === 'host' && (
                      <button
                        type="button"
                        onClick={() => {
                          const st = hostRef.current?.startMatch();
                          if (!st) showToast('Need at least 2 active players or bots.');
                        }}
                        className="cartoon-btn w-full flex items-center justify-center gap-2 rounded-xl bg-[#8CE94C] py-2.5 font-display text-lg mt-2"
                      >
                        <Play className="w-4 h-4 fill-[#141414]" />
                        Start Multiplayer Match
                      </button>
                    )}
                  </div>

                  {/* Lobby Chat */}
                  <div className="rounded-2xl border-2 border-[#141414] bg-white p-3 space-y-2">
                    <div className="font-display text-base">Lobby Chat</div>
                    <div className="h-32 overflow-y-auto space-y-1 text-xs font-bold bg-[#FFFBF0] rounded-xl border-2 border-[#141414] p-2">
                      {chat.length === 0 && <div className="text-[#141414]/45">No messages yet…</div>}
                      {chat.map((m) => (
                        <div key={m.id}>
                          <span className="font-black">{m.senderName}: </span>
                          {m.text}
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1">
                      {['Ready!', 'GLHF', 'Wait'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => handleSendChat(em, true)}
                          className="rounded-lg border-2 border-[#141414] bg-[#FFE066] px-2 py-0.5 text-[11px] font-extrabold"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chatInput.trim()) return;
                        handleSendChat(chatInput.trim(), false);
                        setChatInput('');
                      }}
                      className="flex gap-1"
                    >
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Say hi…"
                        className="flex-1 rounded-lg border-2 border-[#141414] px-2 py-1 text-xs font-bold"
                      />
                      <button type="submit" className="cartoon-btn rounded-lg bg-[#8CE94C] px-3 py-1 text-xs font-extrabold">
                        Send
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
