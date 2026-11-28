import { NEUTRAL_COLORS, PLAYER_COLORS, THEME_COLORS } from '../engine/config';
import { hash2D } from '../engine/rng';
import type { GameState, LegalMove, MapTheme, Tile } from '../engine/types';
import type { PlanningArrow } from '../net/protocol';
import { TILE_SIZE, type Camera } from './camera';
import { drawBuilding, drawPiece } from './sprites';

export interface ActiveParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface FloatingPopup {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface PieceSlideAnim {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
}

export interface CaptureGhost {
  x: number;
  y: number;
  color: string;
  pieceType: string;
  life: number;
}

export interface BoardRenderExtras {
  selectedPieceId: string | null;
  legalMoves: LegalMove[];
  highlightBuildTiles: { x: number; y: number }[];
  premoveTargets: { fromX: number; fromY: number; toX: number; toY: number }[];
  arrows: PlanningArrow[];
  draftArrow: { fromX: number; fromY: number; toX: number; toY: number } | null;
  visibleTiles: boolean[][] | null;
  showCoordinates: boolean;
  colorblindPatterns: boolean;
  hoverTile: { x: number; y: number } | null;
  tutorialHighlights?: { x: number; y: number; color?: string }[];
}

export class BoardRenderer {
  private particles: ActiveParticle[] = Array.from({ length: 120 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 4,
    color: '#FFD43B',
  }));
  private particleCursor = 0;
  private popups: FloatingPopup[] = [];
  private slideAnims = new Map<string, PieceSlideAnim>();
  private claimFloods = new Map<string, number>();
  private shakeTrauma = 0;
  private lastProcessedEventIds = new Set<string>();
  private starCache: { x: number; y: number; r: number; phase: number }[] = [];
  private terrainCache: HTMLCanvasElement | null = null;
  private cachedStateRef: GameState | null = null;
  private cachedColorblind = false;
  private cachedCoords = false;

  constructor() {
    for (let i = 0; i < 160; i++) {
      this.starCache.push({
        x: hash2D(i, 1, 901) * 4000 - 800,
        y: hash2D(i, 2, 901) * 3000 - 600,
        r: 1 + hash2D(i, 3, 901) * 2.2,
        phase: hash2D(i, 4, 901) * Math.PI * 2,
      });
    }
  }

  ingestEvents(state: GameState, speedMult = 1): void {
    for (const ev of state.lastEvents) {
      if (this.lastProcessedEventIds.has(ev.id)) continue;
      this.lastProcessedEventIds.add(ev.id);
      if (this.lastProcessedEventIds.size > 400) {
        const first = this.lastProcessedEventIds.values().next().value;
        if (first) this.lastProcessedEventIds.delete(first);
      }

      if (ev.kind === 'move' || ev.kind === 'portal') {
        const p = state.pieces.find((pc) => pc.x === ev.toX && pc.y === ev.toY);
        if (p && ev.fromX !== undefined && ev.fromY !== undefined) {
          this.slideAnims.set(p.id, {
            fromX: ev.fromX,
            fromY: ev.fromY,
            toX: ev.toX,
            toY: ev.toY,
            progress: 0,
          });
        }
        if (ev.kind === 'portal') {
          this.spawnBurst((ev.toX + 0.5) * TILE_SIZE, (ev.toY + 0.5) * TILE_SIZE, '#B14AED', 14);
        }
      } else if (ev.kind === 'capture') {
        this.spawnBurst((ev.toX + 0.5) * TILE_SIZE, (ev.toY + 0.5) * TILE_SIZE, ev.color ?? '#FF595E', 16);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      } else if (ev.kind === 'claim') {
        this.claimFloods.set(`${ev.toX},${ev.toY}`, 0);
      } else if (ev.kind === 'nuke') {
        this.spawnBurst((ev.toX + 0.5) * TILE_SIZE, (ev.toY + 0.5) * TILE_SIZE, '#FF595E', 36);
        this.spawnBurst((ev.toX + 0.5) * TILE_SIZE, (ev.toY + 0.5) * TILE_SIZE, '#FFD43B', 24);
        this.shakeTrauma = 1;
      } else if (ev.kind === 'gold' && ev.text) {
        this.popups.push({
          id: ev.id,
          x: (ev.toX + 0.5) * TILE_SIZE,
          y: (ev.toY + 0.25) * TILE_SIZE,
          text: ev.text,
          color: ev.color ?? '#FFD43B',
          life: 0,
          maxLife: 1.2 / speedMult,
        });
      }
    }
  }

  tick(dt: number, speedMult = 1): void {
    const step = dt * speedMult;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);

    for (const [id, anim] of this.slideAnims.entries()) {
      anim.progress += step * 6.5;
      if (anim.progress >= 1) this.slideAnims.delete(id);
    }

    for (const [key, prog] of this.claimFloods.entries()) {
      const next = prog + step * 5.2;
      if (next >= 1) this.claimFloods.delete(key);
      else this.claimFloods.set(key, next);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      pop.y -= dt * 26;
      if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  private spawnBurst(wx: number, wy: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 55 + Math.random() * 110;
      p.active = true;
      p.x = wx;
      p.y = wy;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.3;
      p.size = 3.5 + Math.random() * 4;
      p.color = color;
    }
  }

  private drawStaticTerrainRange(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    colorblindPatterns: boolean,
    showCoordinates: boolean
  ): void {
    const theme = THEME_COLORS[state.theme as MapTheme] ?? THEME_COLORS.ocean;
    const playerColorMap = new Map<number, (typeof PLAYER_COLORS)[number]>();
    for (const p of state.players) {
      const opt = PLAYER_COLORS.find((c) => c.id === p.colorId) ?? PLAYER_COLORS[0];
      playerColorMap.set(p.id, opt);
    }

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const tile = state.tiles[y][x];
        if (tile.terrain === 'void') continue;
        const isDark = (x + y) % 2 === 1;
        const wx = x * TILE_SIZE;
        const wy = y * TILE_SIZE;

        if (tile.terrain === 'water') {
          if (state.theme === 'space') continue;
          ctx.fillStyle = isDark ? theme.waterDark : theme.waterLight;
          ctx.fillRect(wx, wy, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          continue;
        }

        if (tile.owner === null) {
          ctx.fillStyle = isDark ? NEUTRAL_COLORS.dark : NEUTRAL_COLORS.light;
          ctx.fillRect(wx, wy, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        } else {
          const pCol = playerColorMap.get(tile.owner);
          const fill = pCol ? (isDark ? pCol.dark : pCol.light) : NEUTRAL_COLORS.light;
          ctx.fillStyle = fill;
          ctx.fillRect(wx, wy, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          if (colorblindPatterns && pCol) {
            this.drawColorblindPattern(ctx, wx, wy, pCol.pattern);
          }
        }

        if (tile.poisonTurns > 0) {
          ctx.fillStyle = 'rgba(116, 209, 52, 0.55)';
          ctx.fillRect(wx, wy, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#141414';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('☠', wx + TILE_SIZE / 2, wy + TILE_SIZE / 2);
        }

        if (tile.webOwner !== null) {
          this.drawSpiderWeb(ctx, wx + TILE_SIZE / 2, wy + TILE_SIZE / 2, TILE_SIZE * 0.42);
        }
      }
    }

    // Thick black wobbly outlines around landmasses AND territory blobs
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = state.tiles[y][x];
        if (t.terrain !== 'land') continue;
        const wx = x * TILE_SIZE;
        const wy = y * TILE_SIZE;

        const top = state.tiles[y - 1]?.[x];
        const left = state.tiles[y]?.[x - 1];
        const right = state.tiles[y]?.[x + 1];
        const bottom = state.tiles[y + 1]?.[x];

        if (!top || top.terrain !== 'land' || top.owner !== t.owner) {
          this.addWobblyEdge(ctx, wx, wy, wx + TILE_SIZE, wy, x, y, 0);
        }
        if (!left || left.terrain !== 'land' || left.owner !== t.owner) {
          this.addWobblyEdge(ctx, wx, wy, wx, wy + TILE_SIZE, x, y, 1);
        }
        if (!right || right.terrain !== 'land') {
          this.addWobblyEdge(ctx, wx + TILE_SIZE, wy, wx + TILE_SIZE, wy + TILE_SIZE, x + 1, y, 1);
        }
        if (!bottom || bottom.terrain !== 'land') {
          this.addWobblyEdge(ctx, wx, wy + TILE_SIZE, wx + TILE_SIZE, wy + TILE_SIZE, x, y + 1, 0);
        }
      }
    }
    ctx.stroke();

    if (showCoordinates) {
      ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (state.tiles[y][x].terrain === 'land') {
            ctx.fillText(`${x},${y}`, x * TILE_SIZE + 3, y * TILE_SIZE + 2);
          }
        }
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camera: Camera,
    vw: number,
    vh: number,
    timeSec: number,
    extras: BoardRenderExtras
  ): void {
    const theme = THEME_COLORS[state.theme as MapTheme] ?? THEME_COLORS.ocean;

    // Background fill
    ctx.fillStyle = theme.voidBg;
    ctx.fillRect(0, 0, vw, vh);

    // Space starfield background
    if (state.theme === 'space') {
      ctx.save();
      for (const st of this.starCache) {
        const sx = ((st.x - camera.x * 0.25) % vw + vw) % vw;
        const sy = ((st.y - camera.y * 0.25) % vh + vh) % vh;
        const alpha = 0.45 + 0.5 * Math.sin(timeSec * 2.2 + st.phase);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const shakeMag = this.shakeTrauma * this.shakeTrauma * 12;
    const shakeX = shakeMag > 0.1 ? (Math.sin(timeSec * 65) * shakeMag) : 0;
    const shakeY = shakeMag > 0.1 ? (Math.cos(timeSec * 58) * shakeMag) : 0;

    ctx.save();
    ctx.translate(vw / 2 + shakeX, vh / 2 + shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // Compute visible tile bounds for 100x100 performance
    const halfW = vw / (2 * camera.zoom);
    const halfH = vh / (2 * camera.zoom);
    const minX = Math.max(0, Math.floor((camera.x - halfW) / TILE_SIZE) - 1);
    const maxX = Math.min(state.width - 1, Math.ceil((camera.x + halfW) / TILE_SIZE) + 1);
    const minY = Math.max(0, Math.floor((camera.y - halfH) / TILE_SIZE) - 1);
    const maxY = Math.min(state.height - 1, Math.ceil((camera.y + halfH) / TILE_SIZE) + 1);

    const worldW = state.width * TILE_SIZE;
    const worldH = state.height * TILE_SIZE;
    if (typeof document !== 'undefined' && worldW <= 3200 && worldH <= 3200) {
      if (
        !this.terrainCache ||
        this.terrainCache.width !== worldW ||
        this.terrainCache.height !== worldH ||
        this.cachedStateRef !== state ||
        this.cachedColorblind !== extras.colorblindPatterns ||
        this.cachedCoords !== extras.showCoordinates
      ) {
        if (!this.terrainCache) this.terrainCache = document.createElement('canvas');
        this.terrainCache.width = worldW;
        this.terrainCache.height = worldH;
        const tctx = this.terrainCache.getContext('2d');
        if (tctx) {
          tctx.clearRect(0, 0, worldW, worldH);
          this.drawStaticTerrainRange(
            tctx,
            state,
            0,
            state.width - 1,
            0,
            state.height - 1,
            extras.colorblindPatterns,
            extras.showCoordinates
          );
        }
        this.cachedStateRef = state;
        this.cachedColorblind = extras.colorblindPatterns;
        this.cachedCoords = extras.showCoordinates;
      }
      ctx.drawImage(this.terrainCache, 0, 0);

      // Draw active flood-fill animations on newly claimed tiles
      if (this.claimFloods.size > 0) {
        for (const [key, flood] of this.claimFloods.entries()) {
          const [xs, ys] = key.split(',');
          const tx = Number(xs);
          const ty = Number(ys);
          const tile = state.tiles[ty]?.[tx];
          if (!tile || tile.owner === null) continue;
          const p = state.players.find((pl) => pl.id === tile.owner);
          const pCol = PLAYER_COLORS.find((c) => c.id === p?.colorId);
          if (!pCol) continue;
          const isDark = (tx + ty) % 2 === 1;
          const wx = tx * TILE_SIZE;
          const wy = ty * TILE_SIZE;
          ctx.fillStyle = isDark ? NEUTRAL_COLORS.dark : NEUTRAL_COLORS.light;
          ctx.fillRect(wx, wy, TILE_SIZE, TILE_SIZE);
          const inset = (1 - Math.min(1, flood)) * (TILE_SIZE * 0.45);
          ctx.fillStyle = isDark ? pCol.dark : pCol.light;
          ctx.fillRect(wx + inset, wy + inset, TILE_SIZE - inset * 2, TILE_SIZE - inset * 2);
        }
      }
    } else {
      this.drawStaticTerrainRange(
        ctx,
        state,
        minX,
        maxX,
        minY,
        maxY,
        extras.colorblindPatterns,
        extras.showCoordinates
      );
    }

    // 2. Armed Nuke 3x3 red danger zones
    for (const p of state.pieces) {
      if (p.type === 'nuke' && p.nukeArmed) {
        const pulse = 0.22 + 0.14 * Math.sin(timeSec * 8);
        ctx.fillStyle = `rgba(255, 59, 48, ${pulse.toFixed(2)})`;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = p.x + dx;
            const ny = p.y + dy;
            if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) {
              ctx.fillRect(nx * TILE_SIZE, ny * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
          }
        }
      }
    }

    // 4. Hover highlight & tutorial highlights
    if (extras.hoverTile) {
      const { x, y } = extras.hoverTile;
      if (x >= 0 && y >= 0 && x < state.width && y < state.height) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x * TILE_SIZE + 2, y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      }
    }

    if (extras.tutorialHighlights) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
      for (const th of extras.tutorialHighlights) {
        ctx.strokeStyle = th.color ?? '#FFD43B';
        ctx.lineWidth = 3 + pulse * 2;
        ctx.strokeRect(th.x * TILE_SIZE + 3, th.y * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      }
    }

    // 5. Build/Spawn valid target highlights
    for (const bt of extras.highlightBuildTiles) {
      const cx = (bt.x + 0.5) * TILE_SIZE;
      const cy = (bt.y + 0.5) * TILE_SIZE;
      ctx.fillStyle = 'rgba(255, 251, 240, 0.55)';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, TILE_SIZE * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6. Buildings
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const tile = state.tiles[y][x];
        if (!tile.building) continue;
        if (extras.visibleTiles && !extras.visibleTiles[y][x]) continue;
        drawBuilding(
          ctx,
          tile.building,
          (x + 0.5) * TILE_SIZE,
          (y + 0.5) * TILE_SIZE,
          TILE_SIZE,
          state.players,
          timeSec
        );
      }
    }

    // 7. Legal move indicators (matching trailer dots + red capture rings)
    for (const m of extras.legalMoves) {
      const cx = (m.x + 0.5) * TILE_SIZE;
      const cy = (m.y + 0.5) * TILE_SIZE;
      if (m.kind === 'capture' || m.kind === 'ranged_fire') {
        ctx.strokeStyle = '#FF3B30';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.38, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.kind === 'teleport') {
        ctx.strokeStyle = '#B14AED';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.kind === 'embark' || m.kind === 'disembark') {
        ctx.strokeStyle = '#20C997';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 8. Pieces (with slide interpolation & fog culling)
    for (const piece of state.pieces) {
      if (extras.visibleTiles && !extras.visibleTiles[piece.y]?.[piece.x]) continue;
      const anim = this.slideAnims.get(piece.id);
      let drawX = piece.x;
      let drawY = piece.y;
      if (anim) {
        const t = Math.min(1, anim.progress);
        const ease = 1 - Math.pow(1 - t, 3);
        drawX = anim.fromX + (anim.toX - anim.fromX) * ease;
        drawY = anim.fromY + (anim.toY - anim.fromY) * ease;
      }
      if (drawX < minX - 1 || drawX > maxX + 1 || drawY < minY - 1 || drawY > maxY + 1) continue;

      const cx = (drawX + 0.5) * TILE_SIZE;
      const cy = (drawY + 0.5) * TILE_SIZE;
      if (piece.id === extras.selectedPieceId) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.strokeRect(drawX * TILE_SIZE + 3, drawY * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      }
      drawPiece(ctx, piece, cx, cy, TILE_SIZE, state.players, timeSec, piece.id === extras.selectedPieceId);
    }

    // 9. Premove indicators
    for (const pm of extras.premoveTargets) {
      this.drawArrow(
        ctx,
        (pm.fromX + 0.5) * TILE_SIZE,
        (pm.fromY + 0.5) * TILE_SIZE,
        (pm.toX + 0.5) * TILE_SIZE,
        (pm.toY + 0.5) * TILE_SIZE,
        'rgba(51, 154, 240, 0.85)',
        true
      );
    }

    // 10. Planning Arrows
    for (const arr of extras.arrows) {
      this.drawArrow(
        ctx,
        (arr.fromX + 0.5) * TILE_SIZE,
        (arr.fromY + 0.5) * TILE_SIZE,
        (arr.toX + 0.5) * TILE_SIZE,
        (arr.toY + 0.5) * TILE_SIZE,
        arr.color
      );
    }
    if (extras.draftArrow) {
      this.drawArrow(
        ctx,
        (extras.draftArrow.fromX + 0.5) * TILE_SIZE,
        (extras.draftArrow.fromY + 0.5) * TILE_SIZE,
        (extras.draftArrow.toX + 0.5) * TILE_SIZE,
        (extras.draftArrow.toY + 0.5) * TILE_SIZE,
        'rgba(255, 146, 43, 0.85)'
      );
    }

    // 11. Fog of war shroud
    if (extras.visibleTiles) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (!extras.visibleTiles[y][x] && state.tiles[y][x].terrain !== 'void') {
            ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          }
        }
      }
    }

    // 12. Coordinates overlay
    if (extras.showCoordinates && camera.zoom >= 0.6) {
      ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (state.tiles[y][x].terrain === 'land') {
            ctx.fillText(`${x},${y}`, x * TILE_SIZE + 3, y * TILE_SIZE + 2);
          }
        }
      }
    }

    // 13. Particles & floating "+gold" popups
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const pop of this.popups) {
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 18px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#141414';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private addWobblyEdge(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    seedX: number,
    seedY: number,
    axis: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const nx = -dy / TILE_SIZE;
    const ny = dx / TILE_SIZE;
    const j1 = (hash2D(seedX * 3 + axis, seedY * 3 + 1, 77) - 0.5) * 4.0;
    const j2 = (hash2D(seedX * 3 + axis, seedY * 3 + 2, 77) - 0.5) * 4.0;

    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + dx * 0.35 + nx * j1, y1 + dy * 0.35 + ny * j1);
    ctx.lineTo(x1 + dx * 0.7 + nx * j2, y1 + dy * 0.7 + ny * j2);
    ctx.lineTo(x2, y2);
  }

  private drawSpiderWeb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawColorblindPattern(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    pattern: string
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.22)';
    ctx.fillStyle = 'rgba(20, 20, 20, 0.22)';
    ctx.lineWidth = 1.5;
    if (pattern === 'dots') {
      ctx.beginPath();
      ctx.arc(wx + TILE_SIZE * 0.25, wy + TILE_SIZE * 0.25, 2.5, 0, Math.PI * 2);
      ctx.arc(wx + TILE_SIZE * 0.75, wy + TILE_SIZE * 0.75, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pattern === 'stripes') {
      ctx.beginPath();
      ctx.moveTo(wx + 8, wy + 8);
      ctx.lineTo(wx + TILE_SIZE - 8, wy + 8);
      ctx.moveTo(wx + 8, wy + TILE_SIZE - 8);
      ctx.lineTo(wx + TILE_SIZE - 8, wy + TILE_SIZE - 8);
      ctx.stroke();
    } else if (pattern === 'hatch') {
      ctx.beginPath();
      ctx.moveTo(wx + 6, wy + TILE_SIZE - 6);
      ctx.lineTo(wx + TILE_SIZE - 6, wy + 6);
      ctx.stroke();
    } else if (pattern === 'cross') {
      ctx.beginPath();
      ctx.moveTo(wx + TILE_SIZE * 0.3, wy + TILE_SIZE * 0.3);
      ctx.lineTo(wx + TILE_SIZE * 0.7, wy + TILE_SIZE * 0.7);
      ctx.moveTo(wx + TILE_SIZE * 0.7, wy + TILE_SIZE * 0.3);
      ctx.lineTo(wx + TILE_SIZE * 0.3, wy + TILE_SIZE * 0.7);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.rect(wx + TILE_SIZE * 0.35, wy + TILE_SIZE * 0.35, TILE_SIZE * 0.3, TILE_SIZE * 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    dashed = false
  ): void {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 10) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    if (dashed) ctx.setLineDash([8, 6]);

    const headLen = 14;
    const endX = x2 - Math.cos(angle) * (headLen * 0.6);
    const endY = y2 - Math.sin(angle) * (headLen * 0.6);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function tileOwnerColor(tile: Tile, state: GameState): string {
  if (tile.owner === null) return NEUTRAL_COLORS.light;
  const p = state.players.find((pl) => pl.id === tile.owner);
  return PLAYER_COLORS.find((c) => c.id === p?.colorId)?.ui ?? '#FFD43B';
}
