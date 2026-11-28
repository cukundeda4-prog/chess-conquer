import { useState } from 'react';
import { ArrowLeft, FolderOpen, Play, SlidersHorizontal } from 'lucide-react';
import { getDefaultRulesForMode, PLAYER_COLORS, UNIT_DEFINITIONS, UNIT_ORDER } from '../engine/config';
import { BUILTIN_MAPS } from '../engine/maps';
import type { AiDifficulty, GameMode, SlotType, WinConditionType } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { PieceSvgIcon } from './PieceSvgIcon';

export function GameSetupModal() {
  const setup = useGameStore((s) => s.setup);
  const setSetup = useGameStore((s) => s.setSetup);
  const customMaps = useGameStore((s) => s.customMaps);
  const hasSavedSpGame = useGameStore((s) => s.hasSavedSpGame);
  const startSingleplayerMatch = useGameStore((s) => s.startSingleplayerMatch);
  const loadSavedSingleplayer = useGameStore((s) => s.loadSavedSingleplayer);
  const setScreen = useGameStore((s) => s.setScreen);

  const [showSandbox, setShowSandbox] = useState(setup.mode === 'sandbox');
  const [alliancesEnabled, setAlliancesEnabled] = useState(true);

  const allMaps = [...BUILTIN_MAPS, ...customMaps];
  const activeCount = setup.slots.filter((s) => s.slotType !== 'closed').length;

  const handleModeChange = (mode: GameMode) => {
    const defaultRules = getDefaultRulesForMode(mode);
    setShowSandbox(mode === 'sandbox');
    setSetup((prev) => ({
      ...prev,
      mode,
      startingGold: mode === 'chaos' ? 18 : 10,
      turnTimerSec: mode === 'chaos' ? 0 : prev.turnTimerSec,
      rules: defaultRules,
    }));
  };

  const handleStart = () => {
    if (activeCount < 2) return;
    const finalSetup = structuredClone(setup);
    if (!alliancesEnabled) {
      finalSetup.slots = finalSetup.slots.map((s) => ({ ...s, team: s.id }));
    }
    startSingleplayerMatch(finalSetup);
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-[#55A9D3] p-4 md:p-8 flex flex-col items-center">
      <div className="cartoon-panel w-full max-w-5xl rounded-3xl p-5 md:p-7 text-[#141414]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen('title')}
              className="cartoon-btn rounded-xl bg-white p-2.5"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-3xl md:text-4xl">Match Setup</h1>
          </div>

          <div className="flex items-center gap-2">
            {hasSavedSpGame && (
              <button
                type="button"
                onClick={() => loadSavedSingleplayer()}
                className="cartoon-btn flex items-center gap-2 rounded-xl bg-[#FFFBF0] px-4 py-2 font-bold text-sm"
              >
                <FolderOpen className="w-4 h-4" />
                Resume Saved
              </button>
            )}
            <button
              type="button"
              disabled={activeCount < 2}
              onClick={handleStart}
              className="cartoon-btn flex items-center gap-2 rounded-xl bg-[#8CE94C] px-6 py-2.5 font-display text-xl"
            >
              <Play className="w-5 h-5 fill-[#141414]" />
              Start Match
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Map & Mode Settings */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <label htmlFor="setup-map" className="block text-sm font-extrabold mb-1">
                Map
              </label>
              <select
                id="setup-map"
                value={setup.mapId}
                onChange={(e) => setSetup((p) => ({ ...p, mapId: e.target.value }))}
                className="w-full rounded-xl border-2 border-[#141414] bg-white px-3 py-2 font-bold"
              >
                {allMaps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.width}×{m.height} · {m.spawns.length} spawns)
                  </option>
                ))}
              </select>
              <p className="text-xs text-[#141414]/70 mt-1">
                {allMaps.find((m) => m.id === setup.mapId)?.description}
              </p>
            </div>

            <div>
              <span className="block text-sm font-extrabold mb-1.5">Game Mode</span>
              <div className="grid grid-cols-2 gap-2">
                {(['classic', 'advanced', 'chaos', 'sandbox'] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeChange(m)}
                    className={`rounded-xl border-2 border-[#141414] px-3 py-2 text-left transition-colors ${
                      setup.mode === m ? 'bg-[#FFD43B]' : 'bg-white hover:bg-[#FFF3BF]'
                    }`}
                  >
                    <div className="font-display text-base capitalize">{m}</div>
                    <div className="text-[11px] font-semibold text-[#141414]/70">
                      {m === 'classic' && 'Core chess + Boats & Builders'}
                      {m === 'advanced' && 'All 14 special units enabled'}
                      {m === 'chaos' && 'Random neutral spawns & 50% Nukes'}
                      {m === 'sandbox' && 'Customize every rule & unit'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="setup-win" className="block text-sm font-extrabold mb-1">
                  Win Condition
                </label>
                <select
                  id="setup-win"
                  value={setup.winCondition}
                  onChange={(e) => setSetup((p) => ({ ...p, winCondition: e.target.value as WinConditionType }))}
                  className="w-full rounded-xl border-2 border-[#141414] bg-white px-3 py-2 font-bold text-sm"
                >
                  <option value="last_standing">Last Standing</option>
                  <option value="domination">Domination ({setup.dominationPercent}%)</option>
                  <option value="gold">Gold Victory ({setup.goldTarget}g)</option>
                  <option value="turn_limit">Turn Limit ({setup.turnLimit})</option>
                </select>
              </div>

              <div>
                <label htmlFor="setup-timer" className="block text-sm font-extrabold mb-1">
                  Turn Timer
                </label>
                <select
                  id="setup-timer"
                  value={setup.turnTimerSec}
                  disabled={setup.mode === 'chaos'}
                  onChange={(e) => setSetup((p) => ({ ...p, turnTimerSec: Number(e.target.value) }))}
                  className="w-full rounded-xl border-2 border-[#141414] bg-white px-3 py-2 font-bold text-sm disabled:opacity-50"
                >
                  <option value={0}>Off</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={120}>120 seconds</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="setup-gold" className="block text-sm font-extrabold mb-1">
                  Starting Gold: {setup.startingGold}g
                </label>
                <input
                  id="setup-gold"
                  type="range"
                  min={4}
                  max={50}
                  value={setup.startingGold}
                  onChange={(e) => setSetup((p) => ({ ...p, startingGold: Number(e.target.value) }))}
                  className="w-full accent-[#FF922B]"
                />
              </div>

              <div className="flex flex-col justify-center gap-2">
                <label className="flex items-center gap-2 font-bold text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setup.fogOfWar}
                    onChange={(e) => setSetup((p) => ({ ...p, fogOfWar: e.target.checked }))}
                    className="w-5 h-5 accent-[#339AF0]"
                  />
                  Fog of War
                </label>
                <label className="flex items-center gap-2 font-bold text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alliancesEnabled}
                    onChange={(e) => setAlliancesEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[#339AF0]"
                  />
                  Teams / Alliances
                </label>
              </div>
            </div>
          </div>

          {/* Right: 2–8 Player Slots */}
          <div className="lg:col-span-7">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-extrabold">Players ({activeCount}/8 active — min 2)</span>
              <span className="text-xs font-bold text-[#141414]/65">Supports Hot-Seat & AI vs AI Spectator</span>
            </div>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {setup.slots.map((slot, idx) => {
                const color = PLAYER_COLORS.find((c) => c.id === slot.colorId) ?? PLAYER_COLORS[0];
                const isClosed = slot.slotType === 'closed';
                return (
                  <div
                    key={slot.id}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border-2 border-[#141414] p-2.5 ${
                      isClosed ? 'bg-white/50 opacity-60' : 'bg-white'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-lg border-2 border-[#141414] flex items-center justify-center font-display text-sm shrink-0"
                      style={{ backgroundColor: color.ui }}
                    >
                      {slot.id}
                    </span>

                    <input
                      type="text"
                      aria-label={`Player ${slot.id} name`}
                      value={slot.name}
                      disabled={isClosed}
                      onChange={(e) =>
                        setSetup((prev) => {
                          const slots = [...prev.slots];
                          slots[idx] = { ...slots[idx], name: e.target.value };
                          return { ...prev, slots };
                        })
                      }
                      className="w-32 rounded-lg border-2 border-[#141414]/20 px-2 py-1 text-sm font-bold"
                    />

                    <select
                      aria-label={`Player ${slot.id} controller`}
                      value={slot.slotType}
                      onChange={(e) =>
                        setSetup((prev) => {
                          const slots = [...prev.slots];
                          slots[idx] = { ...slots[idx], slotType: e.target.value as SlotType };
                          return { ...prev, slots };
                        })
                      }
                      className="rounded-lg border-2 border-[#141414] bg-[#FFFBF0] px-2 py-1 text-xs font-extrabold"
                    >
                      <option value="human">Human</option>
                      <option value="ai">AI Bot</option>
                      <option value="closed">Closed</option>
                    </select>

                    {slot.slotType === 'ai' && (
                      <select
                        aria-label={`Player ${slot.id} AI difficulty`}
                        value={slot.aiDifficulty}
                        onChange={(e) =>
                          setSetup((prev) => {
                            const slots = [...prev.slots];
                            slots[idx] = { ...slots[idx], aiDifficulty: e.target.value as AiDifficulty };
                            return { ...prev, slots };
                          })
                        }
                        className="rounded-lg border-2 border-[#141414] bg-white px-2 py-1 text-xs font-bold"
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    )}

                    <select
                      aria-label={`Player ${slot.id} color`}
                      value={slot.colorId}
                      disabled={isClosed}
                      onChange={(e) =>
                        setSetup((prev) => {
                          const slots = [...prev.slots];
                          slots[idx] = { ...slots[idx], colorId: e.target.value };
                          return { ...prev, slots };
                        })
                      }
                      className="rounded-lg border-2 border-[#141414] bg-white px-2 py-1 text-xs font-bold"
                    >
                      {PLAYER_COLORS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>

                    {alliancesEnabled && !isClosed && (
                      <select
                        aria-label={`Player ${slot.id} team`}
                        value={slot.team}
                        onChange={(e) =>
                          setSetup((prev) => {
                            const slots = [...prev.slots];
                            slots[idx] = { ...slots[idx], team: Number(e.target.value) };
                            return { ...prev, slots };
                          })
                        }
                        className="rounded-lg border-2 border-[#141414] bg-white px-2 py-1 text-xs font-bold"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((t) => (
                          <option key={t} value={t}>
                            Team {t}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sandbox Rule Customizer */}
        {showSandbox && (
          <div className="mt-6 border-t-2 border-[#141414]/15 pt-4">
            <div className="flex items-center gap-2 mb-3">
              <SlidersHorizontal className="w-4 h-4" />
              <h2 className="font-display text-xl">Sandbox Rules & Unit Toggles</h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs font-bold">
              <label className="bg-white rounded-xl border-2 border-[#141414] p-2">
                Farm Income: {setup.rules.farmIncome}g
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={setup.rules.farmIncome}
                  onChange={(e) =>
                    setSetup((p) => ({ ...p, rules: { ...p.rules, farmIncome: Number(e.target.value) } }))
                  }
                  className="w-full accent-[#FF922B]"
                />
              </label>
              <label className="bg-white rounded-xl border-2 border-[#141414] p-2">
                Farm Cost: {setup.rules.farmCost}g
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={setup.rules.farmCost}
                  onChange={(e) =>
                    setSetup((p) => ({ ...p, rules: { ...p.rules, farmCost: Number(e.target.value) } }))
                  }
                  className="w-full accent-[#FF922B]"
                />
              </label>
              <label className="bg-white rounded-xl border-2 border-[#141414] p-2">
                Capital Income: {setup.rules.capitalIncome}g
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={setup.rules.capitalIncome}
                  onChange={(e) =>
                    setSetup((p) => ({ ...p, rules: { ...p.rules, capitalIncome: Number(e.target.value) } }))
                  }
                  className="w-full accent-[#FF922B]"
                />
              </label>
              <label className="bg-white rounded-xl border-2 border-[#141414] p-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setup.rules.chaosSpawns}
                  onChange={(e) =>
                    setSetup((p) => ({ ...p, rules: { ...p.rules, chaosSpawns: e.target.checked } }))
                  }
                  className="w-4 h-4"
                />
                Chaos Neutral Spawns
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {UNIT_ORDER.map((u) => {
                const enabled = setup.rules.enabledUnits[u];
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() =>
                      setSetup((p) => ({
                        ...p,
                        rules: {
                          ...p.rules,
                          enabledUnits: { ...p.rules.enabledUnits, [u]: !enabled },
                        },
                      }))
                    }
                    className={`flex items-center gap-1.5 rounded-xl border-2 border-[#141414] px-2.5 py-1 text-xs font-bold ${
                      enabled ? 'bg-[#8CE94C]' : 'bg-white opacity-50'
                    }`}
                  >
                    <PieceSvgIcon type={u} size={18} />
                    {UNIT_DEFINITIONS[u].name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
