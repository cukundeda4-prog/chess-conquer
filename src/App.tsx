import { useEffect } from 'react';
import { useGameStore } from './store/useGameStore';
import { GameScreen } from './ui/GameScreen';
import { GameSetupModal } from './ui/GameSetupModal';
import { LobbyScreen } from './ui/LobbyScreen';
import { MainMenu } from './ui/MainMenu';
import { MapEditor } from './ui/MapEditor';
import { MobileLandscapeGate } from './ui/MobileLandscapeGate';
import { ReplayViewer } from './ui/ReplayViewer';
import { TutorialScreen } from './ui/TutorialScreen';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const gameState = useGameStore((s) => s.gameState);
  const isMultiplayer = useGameStore((s) => s.isMultiplayer);
  const paused = useGameStore((s) => s.paused);
  const quickStartSingleplayer = useGameStore((s) => s.quickStartSingleplayer);
  const setScreen = useGameStore((s) => s.setScreen);
  const setPendingRoomCode = useGameStore((s) => s.setPendingRoomCode);

  // Support ?autostart=1 and ?room=CODE URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      setPendingRoomCode(room.trim().toUpperCase());
      setScreen('lobby');
      return;
    }
    if (params.get('autostart') === '1') {
      quickStartSingleplayer();
    }
  }, [quickStartSingleplayer, setPendingRoomCode, setScreen]);

  // Sync document.body.dataset.state for game state observability
  useEffect(() => {
    if (screen === 'playing' && gameState) {
      if (gameState.winnerPlayerIds !== null) document.body.dataset.state = 'gameover';
      else if (paused) document.body.dataset.state = 'paused';
      else document.body.dataset.state = 'playing';
    } else if (screen === 'title') {
      document.body.dataset.state = 'title';
    } else {
      document.body.dataset.state = screen;
    }
  }, [screen, gameState, paused]);

  const showLobbyShell = screen === 'lobby' || (screen === 'playing' && isMultiplayer);
  const showCornerCredit =
    screen === 'title' || screen === 'setup' || screen === 'lobby';

  return (
    <div className="w-full h-full overflow-hidden relative">
      {screen === 'title' && <MainMenu />}
      {screen === 'setup' && <GameSetupModal />}
      {showLobbyShell && <LobbyScreen />}
      {screen === 'playing' && !isMultiplayer && <GameScreen />}
      {screen === 'editor' && <MapEditor />}
      {screen === 'replay' && <ReplayViewer />}
      {screen === 'tutorial' && <TutorialScreen />}

      <div
        className={`fixed bottom-2.5 left-3 z-30 pointer-events-none rounded-xl border-2 border-[#141414] bg-[#FFFBF0]/95 px-2.5 py-1 text-[11px] font-extrabold text-[#141414] shadow-[0_2px_0_#141414] ${
          showCornerCredit
            ? 'block'
            : 'hidden [@media(min-width:1024px)_and_(min-height:540px)]:block'
        }`}
      >
        Made by Afko Studios
      </div>

      <MobileLandscapeGate />
    </div>
  );
}
