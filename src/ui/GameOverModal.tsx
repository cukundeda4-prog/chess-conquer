import { RotateCcw, Trophy } from 'lucide-react';
import { getColorOption } from '../engine/config';
import type { GameState } from '../engine/types';
import { countFarms, countLandTiles } from '../engine/win';
import { useGameStore } from '../store/useGameStore';

export function GameOverModal({ state }: { state: GameState }) {
  const startSingleplayerMatch = useGameStore((s) => s.startSingleplayerMatch);
  const exitToMenu = useGameStore((s) => s.exitToMenu);
  const isMultiplayer = useGameStore((s) => s.isMultiplayer);
  const setScreen = useGameStore((s) => s.setScreen);

  const { byPlayer } = countLandTiles(state);
  const winners = state.players.filter((p) => state.winnerPlayerIds?.includes(p.id));

  // Territory over time SVG chart
  const stats = state.historyStats;
  const maxRound = Math.max(1, ...stats.map((s) => s.round));
  let maxTerr = 10;
  for (const pt of stats) {
    for (const v of Object.values(pt.territories)) {
      if (v > maxTerr) maxTerr = v;
    }
  }

  const chartW = 520;
  const chartH = 150;
  const pad = 16;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto">
      <div className="cartoon-panel w-full max-w-2xl max-h-[92dvh] overflow-y-auto my-auto rounded-3xl p-4 sm:p-6 text-[#141414]" role="dialog" aria-label="Game Over">
        <div className="flex items-center gap-3 mb-2">
          <div className="rounded-2xl border-3 border-[#141414] bg-[#FFD43B] p-3">
            <Trophy className="w-7 h-7" />
          </div>
          <div>
            <h2 className="font-display text-3xl md:text-4xl">
              {winners.length > 0 ? `${winners.map((w) => w.name).join(' & ')} Wins!` : 'Match Ended'}
            </h2>
            <p className="text-sm font-bold text-[#141414]/75">
              {state.winReason} · {state.round} rounds
            </p>
          </div>
        </div>

        {/* Player summary table */}
        <div className="mt-4 overflow-x-auto rounded-2xl border-2 border-[#141414] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b-2 border-[#141414] bg-[#FFF3BF] text-xs font-extrabold">
              <tr>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">Tiles</th>
                <th className="px-3 py-2">Farms</th>
                <th className="px-3 py-2">Captures</th>
                <th className="px-3 py-2">Gold Earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141414]/15 font-bold tabular-nums">
              {state.players.map((p) => {
                const col = getColorOption(p.colorId);
                return (
                  <tr key={p.id}>
                    <td className="px-3 py-2 flex items-center gap-2">
                      <span
                        className="w-4 h-4 rounded border-2 border-[#141414] inline-block shrink-0"
                        style={{ backgroundColor: col.ui }}
                      />
                      <span>{p.name}</span>
                    </td>
                    <td className="px-3 py-2">{byPlayer[p.id] ?? 0}</td>
                    <td className="px-3 py-2">{countFarms(state, p.id)}</td>
                    <td className="px-3 py-2">{p.piecesCaptured}</td>
                    <td className="px-3 py-2">{p.totalGoldEarned}g</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Territory-over-time graph */}
        {stats.length >= 2 && (
          <div className="mt-4 rounded-2xl border-2 border-[#141414] bg-white p-3">
            <div className="text-xs font-extrabold mb-1">Territory Over Time</div>
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-36">
              <line x1={pad} y1={chartH - pad} x2={chartW - pad} y2={chartH - pad} stroke="#141414" strokeWidth="2" />
              <line x1={pad} y1={pad} x2={pad} y2={chartH - pad} stroke="#141414" strokeWidth="2" />
              {state.players.map((p) => {
                const col = getColorOption(p.colorId).ui;
                const pts = stats
                  .map((pt, idx) => {
                    const x = pad + (idx / Math.max(1, stats.length - 1)) * (chartW - pad * 2);
                    const y = chartH - pad - ((pt.territories[p.id] ?? 0) / maxTerr) * (chartH - pad * 2);
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return <polyline key={p.id} fill="none" stroke={col} strokeWidth="3.5" strokeLinejoin="round" points={pts} />;
              })}
              <text x={chartW - pad} y={chartH - 2} textAnchor="end" fontSize="10" fontWeight="bold">
                Round {maxRound}
              </text>
            </svg>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setScreen('replay')}
            className="cartoon-btn rounded-xl bg-white px-4 py-2.5 font-bold"
          >
            Watch Replay
          </button>
          {!isMultiplayer && (
            <button
              type="button"
              data-start="true"
              onClick={() => startSingleplayerMatch()}
              className="cartoon-btn flex items-center gap-2 rounded-xl bg-[#8CE94C] px-5 py-2.5 font-display text-lg"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
          )}
          <button
            type="button"
            onClick={exitToMenu}
            className="cartoon-btn rounded-xl bg-[#FFD43B] px-5 py-2.5 font-display text-lg"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
