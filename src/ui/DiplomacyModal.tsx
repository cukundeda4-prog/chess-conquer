import { useState } from 'react';
import { Handshake, Swords, X } from 'lucide-react';
import { getColorOption } from '../engine/config';
import { getRelation } from '../engine/diplomacy';
import { getActivePlayer } from '../engine/rules';
import type { GameAction, GameState } from '../engine/types';

export function DiplomacyModal({
  state,
  viewerPlayerId,
  onDispatch,
  onClose,
}: {
  state: GameState;
  viewerPlayerId: number;
  onDispatch: (action: GameAction) => void;
  onClose: () => void;
}) {
  const active = getActivePlayer(state);
  const myId = viewerPlayerId;
  const me = state.players.find((p) => p.id === myId) ?? active;
  const others = state.players.filter((p) => p.id !== me.id && p.alive);
  const [targetId, setTargetId] = useState<number>(others[0]?.id ?? 0);
  const [giveType, setGiveType] = useState<'none' | 'peace' | 'alliance' | 'gold'>('peace');
  const [giveGold, setGiveGold] = useState(10);
  const [peaceTurns, setPeaceTurns] = useState(5);
  const [receiveType, setReceiveType] = useState<'none' | 'peace' | 'alliance' | 'gold'>('peace');
  const [receiveGold, setReceiveGold] = useState(10);

  const isMyTurn = active.id === me.id;
  const incoming = state.pendingOffers.filter((o) => o.toPlayerId === me.id);

  const handleSend = () => {
    if (!isMyTurn || !targetId) return;
    onDispatch({
      type: 'SEND_DIPLOMACY_OFFER',
      playerId: me.id,
      offer: {
        fromPlayerId: me.id,
        toPlayerId: targetId,
        giveType,
        giveGold: giveType === 'gold' ? giveGold : 0,
        givePeaceTurns: giveType === 'peace' ? peaceTurns : 0,
        receiveType,
        receiveGold: receiveType === 'gold' ? receiveGold : 0,
        receivePeaceTurns: receiveType === 'peace' ? peaceTurns : 0,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 overflow-y-auto">
      <div className="cartoon-panel w-full max-w-xl max-h-[92dvh] overflow-y-auto my-auto rounded-3xl p-4 sm:p-6 text-[#141414]" role="dialog" aria-label="Diplomacy">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Handshake className="w-6 h-6" />
            <h2 className="font-display text-3xl">Diplomacy</h2>
          </div>
          <button type="button" onClick={onClose} className="cartoon-btn rounded-xl bg-white p-2" aria-label="Close diplomacy">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Incoming Offers */}
        {incoming.length > 0 && (
          <div className="mb-4 space-y-2">
            <div className="text-xs font-extrabold text-[#E04848]">Incoming Proposals</div>
            {incoming.map((offer) => {
              const sender = state.players.find((p) => p.id === offer.fromPlayerId);
              return (
                <div key={offer.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#141414] bg-[#FFF3BF] p-3">
                  <div className="text-sm font-bold">
                    {sender?.name}: Offers <span className="underline">{offer.giveType}</span>
                    {offer.giveType === 'gold' ? ` (${offer.giveGold}g)` : ''} for{' '}
                    <span className="underline">{offer.receiveType}</span>
                    {offer.receiveType === 'gold' ? ` (${offer.receiveGold}g)` : ''}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!isMyTurn}
                      onClick={() => onDispatch({ type: 'RESPOND_DIPLOMACY_OFFER', playerId: me.id, offerId: offer.id, accept: true })}
                      className="cartoon-btn rounded-lg bg-[#8CE94C] px-3 py-1 text-xs font-extrabold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={!isMyTurn}
                      onClick={() => onDispatch({ type: 'RESPOND_DIPLOMACY_OFFER', playerId: me.id, offerId: offer.id, accept: false })}
                      className="cartoon-btn rounded-lg bg-[#FF595E] text-white px-3 py-1 text-xs font-extrabold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Relationship Matrix */}
        <div className="mb-4">
          <div className="text-xs font-extrabold mb-1.5">Current Relations</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {others.map((other) => {
              const rel = getRelation(state, me.id, other.id);
              const col = getColorOption(other.colorId);
              return (
                <div key={other.id} className="flex items-center justify-between rounded-xl border-2 border-[#141414] bg-white px-3 py-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <span className="w-4 h-4 rounded border-2 border-[#141414]" style={{ backgroundColor: col.ui }} />
                    {other.name}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-extrabold uppercase px-2 py-0.5 rounded border border-[#141414] ${
                        rel.status === 'alliance'
                          ? 'bg-[#8CE94C]'
                          : rel.status === 'peace'
                          ? 'bg-[#FFE066]'
                          : 'bg-[#FF6B6B] text-white'
                      }`}
                    >
                      {rel.status}
                      {rel.status === 'peace' ? ` (${rel.peaceTurnsLeft}t)` : ''}
                    </span>
                    {rel.status !== 'war' && isMyTurn && (
                      <button
                        type="button"
                        onClick={() => onDispatch({ type: 'DECLARE_WAR', playerId: me.id, targetPlayerId: other.id })}
                        title="Declare War"
                        className="rounded-lg border-2 border-[#141414] bg-[#FF595E] text-white p-1"
                      >
                        <Swords className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Draft Offer */}
        {others.length > 0 && (
          <div className="rounded-2xl border-2 border-[#141414] bg-white p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="font-display text-lg">Draft Offer</span>
              <select
                aria-label="Target player"
                value={targetId}
                onChange={(e) => setTargetId(Number(e.target.value))}
                className="rounded-lg border-2 border-[#141414] bg-[#FFFBF0] px-2.5 py-1 text-sm font-bold"
              >
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <div className="text-xs font-extrabold">Give</div>
                <select
                  aria-label="Give"
                  value={giveType}
                  onChange={(e) => setGiveType(e.target.value as typeof giveType)}
                  className="w-full rounded-xl border-2 border-[#141414] bg-[#FFFBF0] px-2.5 py-1.5 font-bold text-sm"
                >
                  <option value="none">Nothing</option>
                  <option value="peace">Peace</option>
                  <option value="alliance">Alliance</option>
                  <option value="gold">Money (Gold)</option>
                </select>
                {giveType === 'gold' && (
                  <div>
                    <div className="text-xs font-bold">${giveGold}</div>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, me.gold)}
                      value={Math.min(giveGold, Math.max(1, me.gold))}
                      onChange={(e) => setGiveGold(Number(e.target.value))}
                      className="w-full accent-[#FFD43B]"
                    />
                  </div>
                )}
                {giveType === 'peace' && (
                  <div className="text-xs font-bold">
                    {peaceTurns} turns
                    <input
                      type="range"
                      min={2}
                      max={15}
                      value={peaceTurns}
                      onChange={(e) => setPeaceTurns(Number(e.target.value))}
                      className="w-full accent-[#FFD43B]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-extrabold">Receive</div>
                <select
                  aria-label="Receive"
                  value={receiveType}
                  onChange={(e) => setReceiveType(e.target.value as typeof receiveType)}
                  className="w-full rounded-xl border-2 border-[#141414] bg-[#FFFBF0] px-2.5 py-1.5 font-bold text-sm"
                >
                  <option value="none">Nothing</option>
                  <option value="peace">Peace</option>
                  <option value="alliance">Alliance</option>
                  <option value="gold">Money (Gold)</option>
                </select>
                {receiveType === 'gold' && (
                  <div>
                    <div className="text-xs font-bold">${receiveGold}</div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={receiveGold}
                      onChange={(e) => setReceiveGold(Number(e.target.value))}
                      className="w-full accent-[#FFD43B]"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={!isMyTurn}
                onClick={handleSend}
                className="cartoon-btn rounded-xl bg-[#FFD43B] px-5 py-2 font-display text-lg"
              >
                {isMyTurn ? 'Send Offer' : 'Wait for your turn'}
              </button>
            </div>
          </div>
        )}

        {/* Recent Diplomacy Log */}
        <div className="mt-4 max-h-28 overflow-y-auto text-xs space-y-1 text-[#141414]/80 font-semibold">
          {state.logs
            .filter((l) => l.kind === 'diplomacy')
            .slice(-8)
            .reverse()
            .map((l) => (
              <div key={l.id}>
                [R{l.round}] {l.text}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
