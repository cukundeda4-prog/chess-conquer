import { NEUTRAL_COLORS, PLAYER_COLORS } from '../engine/config';
import type { Building, Piece, PieceType, Player } from '../engine/types';

function getOwnerColor(ownerId: number, players: Player[]): string {
  if (ownerId === 0) return NEUTRAL_COLORS.piece;
  const p = players.find((pl) => pl.id === ownerId);
  const opt = PLAYER_COLORS.find((c) => c.id === p?.colorId);
  return opt?.piece ?? '#FFE066';
}

export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  building: Building,
  cx: number,
  cy: number,
  size: number,
  players: Player[],
  timeSec: number
): void {
  const roofColor = building.owner === 0 ? '#9AA0A6' : getOwnerColor(building.owner, players);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const s = size * 0.42;

  if (building.type === 'farm') {
    // Little cartoon house matching trailer (white walls, colored pitched roof, thick black outline)
    ctx.fillStyle = '#FFF9EC';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(1.8, size * 0.052);

    // Body
    ctx.beginPath();
    ctx.rect(-s * 0.72, -s * 0.15, s * 1.44, s * 1.0);
    ctx.fill();
    ctx.stroke();

    // Pitched Roof
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(-s * 0.92, -s * 0.1);
    ctx.lineTo(0, -s * 0.92);
    ctx.lineTo(s * 0.92, -s * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Door
    ctx.fillStyle = '#6E472B';
    ctx.beginPath();
    ctx.rect(-s * 0.2, s * 0.25, s * 0.4, s * 0.6);
    ctx.fill();
    ctx.stroke();

    // Window dot
    ctx.fillStyle = '#74C0FC';
    ctx.beginPath();
    ctx.rect(s * 0.28, s * 0.12, s * 0.26, s * 0.26);
    ctx.fill();
    ctx.stroke();
  } else if (building.type === 'capital') {
    // Royal keep with side towers, crown, and waving banner
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(2, size * 0.055);

    // Base walls
    ctx.fillStyle = '#FFF6DF';
    ctx.beginPath();
    ctx.rect(-s * 0.88, -s * 0.22, s * 1.76, s * 1.08);
    ctx.fill();
    ctx.stroke();

    // Roof
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(-s * 1.0, -s * 0.18);
    ctx.lineTo(0, -s * 1.05);
    ctx.lineTo(s * 1.0, -s * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Flag pole + waving pennant
    const wave = Math.sin(timeSec * 4) * s * 0.08;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.05);
    ctx.lineTo(0, -s * 1.45);
    ctx.stroke();

    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.45);
    ctx.lineTo(s * 0.55, -s * 1.32 + wave);
    ctx.lineTo(0, -s * 1.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Arch door
    ctx.fillStyle = '#5C3A21';
    ctx.beginPath();
    ctx.arc(0, s * 0.42, s * 0.26, Math.PI, 0);
    ctx.lineTo(s * 0.26, s * 0.86);
    ctx.lineTo(-s * 0.26, s * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden crown emblem on roof
    ctx.fillStyle = '#FFD43B';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.35);
    ctx.lineTo(-s * 0.35, -s * 0.65);
    ctx.lineTo(-s * 0.12, -s * 0.5);
    ctx.lineTo(0, -s * 0.72);
    ctx.lineTo(s * 0.12, -s * 0.5);
    ctx.lineTo(s * 0.35, -s * 0.65);
    ctx.lineTo(s * 0.3, -s * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (building.type === 'dock') {
    // Wooden pier planks matching trailer frame 00:12
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(1.8, size * 0.05);
    ctx.fillStyle = '#A87344';

    // Side rails
    ctx.fillRect(-s * 0.82, -s * 0.88, s * 0.26, s * 1.76);
    ctx.strokeRect(-s * 0.82, -s * 0.88, s * 0.26, s * 1.76);
    ctx.fillRect(s * 0.56, -s * 0.88, s * 0.26, s * 1.76);
    ctx.strokeRect(s * 0.56, -s * 0.88, s * 0.26, s * 1.76);

    // Horizontal planks
    ctx.fillStyle = '#C68B59';
    for (let i = -2; i <= 2; i++) {
      const py = i * s * 0.34 - s * 0.11;
      ctx.fillRect(-s * 0.88, py, s * 1.76, s * 0.24);
      ctx.strokeRect(-s * 0.88, py, s * 1.76, s * 0.24);
    }

    // Owner pennant post
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (building.type === 'bridge') {
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(1.8, size * 0.05);
    ctx.fillStyle = '#C68B59';
    ctx.fillRect(-s * 0.98, -s * 0.62, s * 1.96, s * 1.24);
    ctx.strokeRect(-s * 0.98, -s * 0.62, s * 1.96, s * 1.24);

    // Plank lines
    for (let i = -2; i <= 2; i++) {
      const px = i * s * 0.38;
      ctx.beginPath();
      ctx.moveTo(px, -s * 0.62);
      ctx.lineTo(px, s * 0.62);
      ctx.stroke();
    }
    // Top/bottom wooden rails
    ctx.fillStyle = '#8F5B32';
    ctx.fillRect(-s * 1.0, -s * 0.72, s * 2.0, s * 0.2);
    ctx.strokeRect(-s * 1.0, -s * 0.72, s * 2.0, s * 0.2);
    ctx.fillRect(-s * 1.0, s * 0.52, s * 2.0, s * 0.2);
    ctx.strokeRect(-s * 1.0, s * 0.52, s * 2.0, s * 0.2);
  } else if (building.type === 'portal') {
    const spin = timeSec * 2.4;
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = Math.max(2, size * 0.05);

    ctx.fillStyle = '#B14AED';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E599F7';
    ctx.beginPath();
    ctx.arc(Math.cos(spin) * s * 0.12, Math.sin(spin) * s * 0.12, s * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFBF0';
    ctx.font = `bold ${Math.round(size * 0.28)}px "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(building.portalLabel ?? 'P', 0, 1);
  }

  ctx.restore();
}

export function drawPieceGlyph(
  ctx: CanvasRenderingContext2D,
  type: PieceType,
  cx: number,
  cy: number,
  size: number,
  fillColor: string,
  dimmed = false
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (dimmed) ctx.globalAlpha = 0.68;

  ctx.fillStyle = fillColor;
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = Math.max(2, size * 0.055);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const r = size * 0.36;

  switch (type) {
    case 'soldier': {
      ctx.beginPath();
      ctx.arc(0, -r * 0.48, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, r * 0.82);
      ctx.quadraticCurveTo(-r * 0.45, r * 0.05, -r * 0.22, -r * 0.18);
      ctx.lineTo(r * 0.22, -r * 0.18);
      ctx.quadraticCurveTo(r * 0.45, r * 0.05, r * 0.55, r * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'rook': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.84);
      ctx.lineTo(-r * 0.48, -r * 0.28);
      ctx.lineTo(-r * 0.64, -r * 0.28);
      ctx.lineTo(-r * 0.64, -r * 0.82);
      ctx.lineTo(-r * 0.34, -r * 0.82);
      ctx.lineTo(-r * 0.34, -r * 0.55);
      ctx.lineTo(-r * 0.12, -r * 0.55);
      ctx.lineTo(-r * 0.12, -r * 0.82);
      ctx.lineTo(r * 0.12, -r * 0.82);
      ctx.lineTo(r * 0.12, -r * 0.55);
      ctx.lineTo(r * 0.34, -r * 0.55);
      ctx.lineTo(r * 0.34, -r * 0.82);
      ctx.lineTo(r * 0.64, -r * 0.82);
      ctx.lineTo(r * 0.64, -r * 0.28);
      ctx.lineTo(r * 0.48, -r * 0.28);
      ctx.lineTo(r * 0.62, r * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'knight': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.84);
      ctx.quadraticCurveTo(-r * 0.55, -r * 0.15, -r * 0.15, -r * 0.65);
      ctx.lineTo(-r * 0.08, -r * 0.92);
      ctx.lineTo(r * 0.25, -r * 0.68);
      ctx.lineTo(r * 0.72, -r * 0.28);
      ctx.lineTo(r * 0.54, -r * 0.02);
      ctx.lineTo(r * 0.18, -r * 0.14);
      ctx.quadraticCurveTo(r * 0.2, r * 0.25, r * 0.6, r * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Eye dot
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      ctx.arc(r * 0.24, -r * 0.42, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'bishop': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, r * 0.84);
      ctx.quadraticCurveTo(-r * 0.52, -r * 0.25, 0, -r * 0.72);
      ctx.quadraticCurveTo(r * 0.52, -r * 0.25, r * 0.58, r * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Top orb
      ctx.beginPath();
      ctx.arc(0, -r * 0.84, r * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Slit
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, -r * 0.3);
      ctx.lineTo(r * 0.18, 0);
      ctx.stroke();
      break;
    }

    case 'queen': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, r * 0.84);
      ctx.lineTo(-r * 0.82, -r * 0.45);
      ctx.lineTo(-r * 0.38, r * 0.05);
      ctx.lineTo(-r * 0.34, -r * 0.72);
      ctx.lineTo(0, -r * 0.12);
      ctx.lineTo(0, -r * 0.86);
      ctx.lineTo(r * 0.34, -r * 0.72);
      ctx.lineTo(r * 0.38, r * 0.05);
      ctx.lineTo(r * 0.82, -r * 0.45);
      ctx.lineTo(r * 0.6, r * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      for (const [ox, oy] of [
        [-r * 0.82, -r * 0.5],
        [-r * 0.34, -r * 0.78],
        [0, -r * 0.9],
        [r * 0.34, -r * 0.78],
        [r * 0.82, -r * 0.5],
      ]) {
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'builder': {
      // Hard-hat + hammer silhouette
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 0.62, Math.PI, 0);
      ctx.lineTo(r * 0.76, r * 0.25);
      ctx.lineTo(-r * 0.76, r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Base wrench/handle
      ctx.beginPath();
      ctx.rect(-r * 0.22, r * 0.25, r * 0.44, r * 0.6);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'boat': {
      // Curved wooden hull
      ctx.fillStyle = '#9C6639';
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, r * 0.15);
      ctx.lineTo(r * 0.95, r * 0.15);
      ctx.quadraticCurveTo(r * 0.72, r * 0.85, 0, r * 0.85);
      ctx.quadraticCurveTo(-r * 0.72, r * 0.85, -r * 0.95, r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Owner trim stripe
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.rect(-r * 0.65, r * 0.24, r * 1.3, r * 0.22);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'dragon': {
      // Winged horned dragon silhouette
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.2);
      ctx.lineTo(-r * 0.35, -r * 0.75);
      ctx.lineTo(0, -r * 0.35);
      ctx.lineTo(r * 0.22, -r * 0.88);
      ctx.lineTo(r * 0.48, -r * 0.55);
      ctx.lineTo(r * 0.88, -r * 0.25);
      ctx.lineTo(r * 0.52, r * 0.05);
      ctx.lineTo(r * 0.55, r * 0.82);
      ctx.lineTo(-r * 0.55, r * 0.82);
      ctx.lineTo(-r * 0.45, r * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      ctx.arc(r * 0.36, -r * 0.34, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'nuke': {
      // Fat rocket bomb silhouette
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.46, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Top cap/fins
      ctx.beginPath();
      ctx.moveTo(-r * 0.36, -r * 0.66);
      ctx.lineTo(r * 0.36, -r * 0.66);
      ctx.lineTo(r * 0.2, -r * 0.36);
      ctx.lineTo(-r * 0.2, -r * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hazard dot
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      ctx.arc(0, r * 0.1, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'spider': {
      // Spider body + 8 legs
      for (const side of [-1, 1]) {
        for (const ly of [-0.4, -0.1, 0.2, 0.5]) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.25, r * ly * 0.6);
          ctx.lineTo(side * r * 0.68, r * (ly - 0.22));
          ctx.lineTo(side * r * 0.88, r * (ly + 0.18));
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(0, -r * 0.25, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.28, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'snake': {
      // Coiled S-shaped cobra silhouette
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, r * 0.78);
      ctx.bezierCurveTo(-r * 0.8, r * 0.25, r * 0.65, r * 0.45, r * 0.45, -r * 0.05);
      ctx.bezierCurveTo(r * 0.3, -r * 0.45, -r * 0.35, -r * 0.2, -r * 0.1, -r * 0.75);
      ctx.lineTo(r * 0.35, -r * 0.68);
      ctx.lineTo(r * 0.18, -r * 0.45);
      ctx.bezierCurveTo(-r * 0.05, -r * 0.15, r * 0.72, -r * 0.25, r * 0.68, r * 0.35);
      ctx.bezierCurveTo(r * 0.65, r * 0.85, -r * 0.2, r * 0.88, -r * 0.55, r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'airplane': {
      // Sleek top-down cartoon plane
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(r * 0.2, -r * 0.25);
      ctx.lineTo(r * 0.92, r * 0.1);
      ctx.lineTo(r * 0.92, r * 0.35);
      ctx.lineTo(r * 0.2, r * 0.22);
      ctx.lineTo(r * 0.14, r * 0.65);
      ctx.lineTo(r * 0.45, r * 0.86);
      ctx.lineTo(0, r * 0.75);
      ctx.lineTo(-r * 0.45, r * 0.86);
      ctx.lineTo(-r * 0.14, r * 0.65);
      ctx.lineTo(-r * 0.2, r * 0.22);
      ctx.lineTo(-r * 0.92, r * 0.35);
      ctx.lineTo(-r * 0.92, r * 0.1);
      ctx.lineTo(-r * 0.2, -r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'catapult': {
      // Frame + throwing arm + wheels
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, r * 0.55);
      ctx.lineTo(r * 0.75, r * 0.55);
      ctx.lineTo(r * 0.55, r * 0.15);
      ctx.lineTo(-r * 0.55, r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Arm
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, r * 0.25);
      ctx.lineTo(-r * 0.55, -r * 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.58, -r * 0.7, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Wheels
      for (const wx of [-r * 0.48, r * 0.48]) {
        ctx.beginPath();
        ctx.arc(wx, r * 0.66, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'portal': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export function drawPiece(
  ctx: CanvasRenderingContext2D,
  piece: Piece,
  cx: number,
  cy: number,
  size: number,
  players: Player[],
  timeSec: number,
  isSelected = false
): void {
  const fill = getOwnerColor(piece.owner, players);
  const bounce = isSelected ? Math.sin(timeSec * 8) * (size * 0.05) - size * 0.06 : 0;

  if (piece.type === 'boat') {
    if (piece.cargo) {
      drawPieceGlyph(ctx, piece.cargo.type, cx, cy - size * 0.14 + bounce, size * 0.76, fill, piece.hasMoved);
    }
    drawPieceGlyph(ctx, 'boat', cx, cy + size * 0.08 + bounce, size, fill, piece.hasMoved);
    return;
  }

  drawPieceGlyph(ctx, piece.type, cx, cy + bounce, size, fill, piece.hasMoved);

  // Dragon copied-icon badge above piece
  if (piece.type === 'dragon' && piece.dragonCopiedType) {
    const bx = cx + size * 0.26;
    const by = cy - size * 0.28 + bounce;
    ctx.save();
    ctx.fillStyle = '#FFFBF0';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(bx, by, size * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawPieceGlyph(ctx, piece.dragonCopiedType, bx, by, size * 0.34, fill, false);
    ctx.restore();
  }

  // Armed Nuke countdown badge
  if (piece.type === 'nuke' && piece.nukeArmed) {
    const pulse = 1 + Math.sin(timeSec * 10) * 0.1;
    ctx.save();
    ctx.translate(cx + size * 0.25, cy - size * 0.26 + bounce);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#FF3B30';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.round(size * 0.22)}px "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(piece.nukeTurnsLeft ?? 1), 0, 1);
    ctx.restore();
  }

  // Catapult reload badge
  if (piece.type === 'catapult' && piece.catapultReload && piece.catapultReload > 0) {
    ctx.save();
    ctx.fillStyle = '#FFFBF0';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx + size * 0.26, cy - size * 0.26 + bounce, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#141414';
    ctx.font = `bold ${Math.round(size * 0.2)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⏳', cx + size * 0.26, cy - size * 0.25 + bounce);
    ctx.restore();
  }
}
