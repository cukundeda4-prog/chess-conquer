import { Volume2, VolumeX, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 overflow-y-auto">
      <div className="cartoon-panel w-full max-w-md max-h-[92dvh] overflow-y-auto my-auto rounded-2xl p-4 sm:p-6 text-[#141414]" role="dialog" aria-label="Settings">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-3xl">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="cartoon-btn rounded-xl bg-white p-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 border-b-2 border-[#141414]/10 pb-3">
            <div>
              <div className="font-bold">Sound Effects</div>
              <div className="text-xs text-[#141414]/65">Procedural WebAudio synth</div>
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ muted: !settings.muted })}
              className={`cartoon-btn flex items-center gap-2 rounded-xl px-4 py-2 font-bold ${
                settings.muted ? 'bg-[#FF595E] text-white' : 'bg-[#8CE94C] text-[#141414]'
              }`}
            >
              {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {settings.muted ? 'Muted' : 'On'}
            </button>
          </div>

          <div className="border-b-2 border-[#141414]/10 pb-3">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="volume-slider" className="font-bold">
                Master Volume
              </label>
              <span className="font-mono-num text-sm font-bold">{Math.round(settings.volume * 100)}%</span>
            </div>
            <input
              id="volume-slider"
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.volume * 100)}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
              className="w-full accent-[#FF922B]"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b-2 border-[#141414]/10 pb-3">
            <div>
              <div className="font-bold">Colorblind Patterns</div>
              <div className="text-xs text-[#141414]/65">Draw distinct patterns on territory tiles</div>
            </div>
            <input
              type="checkbox"
              aria-label="Colorblind Patterns"
              checked={settings.colorblindPatterns}
              onChange={(e) => updateSettings({ colorblindPatterns: e.target.checked })}
              className="w-6 h-6 accent-[#339AF0]"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b-2 border-[#141414]/10 pb-3">
            <div>
              <div className="font-bold">Show Tile Coordinates</div>
              <div className="text-xs text-[#141414]/65">Overlay grid (x,y) coordinates on land</div>
            </div>
            <input
              type="checkbox"
              aria-label="Show Tile Coordinates"
              checked={settings.showCoordinates}
              onChange={(e) => updateSettings({ showCoordinates: e.target.checked })}
              className="w-6 h-6 accent-[#339AF0]"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b-2 border-[#141414]/10 pb-3">
            <div>
              <div className="font-bold">Animation Speed</div>
              <div className="text-xs text-[#141414]/65">Piece slide & AI turn pacing</div>
            </div>
            <div className="flex gap-1">
              {(['slow', 'normal', 'fast'] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => updateSettings({ animationSpeed: spd })}
                  className={`rounded-lg border-2 border-[#141414] px-3 py-1 text-xs font-bold capitalize ${
                    settings.animationSpeed === spd ? 'bg-[#FFD43B]' : 'bg-white'
                  }`}
                >
                  {spd}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="font-bold">Language</div>
            <span className="rounded-lg border-2 border-[#141414] bg-white px-3 py-1 text-xs font-bold">EN</span>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cartoon-btn rounded-xl bg-[#FFD43B] px-6 py-2.5 font-display text-lg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
