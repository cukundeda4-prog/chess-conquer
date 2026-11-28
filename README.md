# Chess Conquer

*Made by Afko Studios*

A hand-drawn 4X turn-based strategy game fusing chess tactics with territory expansion, economy, naval transport, special units, diplomacy, map editing, deterministic replays, an interactive Coach Pawn tutorial, and static WebRTC multiplayer.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Run Unit Tests & Type Check

```bash
npm test
npm run lint
```

## Build & Deploy to Vercel (via GitHub)

```bash
npm run build
```

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com).
3. Set Framework Preset to **Vite**, Build Command to `npm run build`, and Output Directory to `dist` (or leave defaults, `vercel.json` is already configured).
4. `vercel.json` rewrites all routes and `?room=CODE` invite links cleanly to `index.html`.
5. Optional environment variables in Vercel Project Settings: `VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, and `VITE_ICE_SERVERS_JSON` (for custom PeerServer or TURN relay servers).

## How Multiplayer Works (Zero Backend)

- Multiplayer uses **PeerJS (WebRTC DataChannels)** in a **host-authoritative star topology** over HTTPS/WSS.
- The host creates a room with a 5-character code (`peerId = chessconquer-XXXXX`) and runs the authoritative `src/engine/` rules validation.
- Clients send action intents (`MOVE_PIECE`, `SPAWN_UNIT`, `BUILD_STRUCTURE`, diplomacy, `END_TURN`), and the host validates and broadcasts updated state to everyone.
- Disconnect/reconnect: a persistent player token stored in `localStorage` lets dropped players reclaim their slot with the same room code for 60 seconds before an AI bot takes over.
- **Signaling & STUN/TURN Configuration**: By default, PeerJS uses its public HTTPS cloud signaling broker and multi-region Google/Twilio STUN servers. You can point to a custom PeerServer or add TURN servers via `VITE_ICE_SERVERS_JSON` or `src/config.ts` (`APP_CONFIG.net`).

## Tuning Gameplay Rules

All core numbers, unit costs, incomes, colors, and mode defaults live in `src/engine/config.ts`:
- `UNIT_DEFINITIONS` (costs & descriptions for all 14 units)
- `GAME_NUMBERS` (`FARM_COST`, `FARM_INCOME`, `CAPITAL_INCOME`, `TILES_PER_GOLD`, `NEUTRAL_BOUNTY`, `NUKE_ROUNDS_FUSE`, `POISON_ROUNDS`, `FOG_RADIUS`)
- `PLAYER_COLORS` & `THEME_COLORS`

## Known Limitations

- Public PeerJS signaling servers and symmetric NAT firewalls without a TURN relay may prevent direct P2P connections on some corporate/mobile networks; configure a TURN server in `src/config.ts` for strict NAT traversal.
- Host-authoritative WebRTC requires the host browser tab to remain open during a multiplayer match (no host migration).
- Very large custom maps (e.g. `100×100`) are rendered via viewport culling, though initial state cloning during Hard AI 2-ply lookahead can take longer on dense boards.
