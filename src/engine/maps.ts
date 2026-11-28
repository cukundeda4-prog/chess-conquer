import { deflate, inflate } from 'pako';
import { fbm2D, mulberry32 } from './rng';
import type { MapDefinition, MapPlayerSpawn, MapTheme, TerrainType } from './types';

function createEmptyGrid(width: number, height: number, fill: TerrainType = 'water'): TerrainType[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => fill));
}

function paintAsciiMap(
  rows: string[],
  charToTerrain: Record<string, TerrainType> = { '.': 'water', '#': 'land', ' ': 'void' }
): { tiles: TerrainType[][]; spawns: MapPlayerSpawn[]; neutralPieces: { type: 'rook'; x: number; y: number }[] } {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const tiles = createEmptyGrid(width, height, 'water');
  const spawns: MapPlayerSpawn[] = [];
  const neutralPieces: { type: 'rook'; x: number; y: number }[] = [];

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch >= '1' && ch <= '8') {
        tiles[y][x] = 'land';
        spawns.push({ playerSlot: Number(ch), x, y });
      } else if (ch === 'R') {
        tiles[y][x] = 'land';
        neutralPieces.push({ type: 'rook', x, y });
      } else if (ch in charToTerrain) {
        tiles[y][x] = charToTerrain[ch];
      } else {
        tiles[y][x] = 'water';
      }
    }
  }

  spawns.sort((a, b) => a.playerSlot - b.playerSlot);
  return { tiles, spawns, neutralPieces };
}

const DUEL_ISLAND_ASCII = [
  '........................',
  '..#######......#######..',
  '.#########....#########.',
  '.##1####R##..##R####2##.',
  '.##########..##########.',
  '..####...##..##...####..',
  '..###..#.##..##.#..###..',
  '...##.#####R#######.##..',
  '...##.#######R#####.##..',
  '..###..#.##..##.#..###..',
  '..####...##..##...####..',
  '.##########..##########.',
  '.##3####R##..##R####4##.',
  '.#########....#########.',
  '..#######......#######..',
  '........................',
];

const ARCHIPELAGO_ASCII = [
  '..........................',
  '.######...........######..',
  '.##1####..#####..####2##..',
  '.######R..##R##..R######..',
  '..#####....###....#####...',
  '..........................',
  '....####..######..####....',
  '...##5##..##R###..##6##...',
  '...#####..######..#####...',
  '...........####...........',
  '...#####..######..#####...',
  '...##7##..###R##..##8##...',
  '....####..######..####....',
  '..........................',
  '..#####....###....#####...',
  '.######R..##R##..R######..',
  '.##3####..#####..####4##..',
  '.######...........######..',
  '..........................',
];

const FOUR_CORNERS_ASCII = [
  '..........................',
  '.########........########.',
  '.##1######......######2##.',
  '.######R##..##..##R######.',
  '.#########.####.#########.',
  '..######..######..######..',
  '...####..###R####..####...',
  '........##########........',
  '...###..####..####..###...',
  '..##5#..###....###..#6##..',
  '..##R#..###....###..#R##..',
  '...###..####..####..###...',
  '........##########........',
  '...####..####R###..####...',
  '..######..######..######..',
  '.#########.####.#########.',
  '.######R##..##..##R######.',
  '.##3######......######4##.',
  '.########........########.',
  '..........................',
];

const SPACE_STATION_ASCII = [
  '........................',
  '.######..........######.',
  '.##1###...####...###2##.',
  '.######...#R##...######.',
  '..####....####....####..',
  '..........####..........',
  '....####.######.####....',
  '...##5##.#R##R#.##6##...',
  '...#####.######.#####...',
  '..........####..........',
  '..####....####....####..',
  '.######...##R#...######.',
  '.##3###...####...###4##.',
  '.######..........######.',
  '........................',
];

const WORLD_MAP_ASCII = [
  '....................................',
  '...#####..####.....#####....######..',
  '..##1###..####....###2####.####R###.',
  '..#######..###...##################.',
  '...######.......####R####.#########.',
  '....####........######....########..',
  '.....###...###............########..',
  '......##3##.......#######.######....',
  '.......####......#########.####.....',
  '.......#####....####5######.........',
  '........####R...#####R####....##....',
  '........#####....#########...####...',
  '........####......####6##.....##....',
  '.........###.......#####............',
  '.........##4.......####......######.',
  '.........###.......###.......##7###.',
  '.........##..................######.',
  '....................................',
];

function buildPreset(
  id: string,
  name: string,
  description: string,
  theme: MapTheme,
  rows: string[]
): MapDefinition {
  const { tiles, spawns, neutralPieces } = paintAsciiMap(rows);
  return {
    id,
    name,
    description,
    theme,
    width: tiles[0].length,
    height: tiles.length,
    isBuiltin: true,
    tiles,
    spawns,
    neutralPieces,
    neutralBuildings: [],
  };
}

export const BUILTIN_MAPS: MapDefinition[] = [
  buildPreset(
    'duel_island',
    'Duel Island',
    'Twin mirrored continents separated by sea channels and a central bridgehead.',
    'ocean',
    DUEL_ISLAND_ASCII
  ),
  buildPreset(
    'archipelago',
    'Archipelago',
    'Scattered islands connected by shallow bays — ideal for Docks, Boats, and Bridges.',
    'ocean',
    ARCHIPELAGO_ASCII
  ),
  buildPreset(
    'four_corners',
    'Four Corners',
    'Symmetrical corners converging on a contested ring continent.',
    'ocean',
    FOUR_CORNERS_ASCII
  ),
  buildPreset(
    'space_station',
    'Space Station',
    'Orbital docking platforms floating in deep starlight — built for Portals and Airplanes.',
    'space',
    SPACE_STATION_ASCII
  ),
  buildPreset(
    'world_map',
    'World Map',
    'Classic pixelated continents across the globe with strategic sea crossings.',
    'ocean',
    WORLD_MAP_ASCII
  ),
];

export function getMapById(id: string, customMaps: MapDefinition[] = []): MapDefinition {
  return (
    customMaps.find((m) => m.id === id) ??
    BUILTIN_MAPS.find((m) => m.id === id) ??
    BUILTIN_MAPS[0]
  );
}

export function generateIslandMap(options: {
  width: number;
  height: number;
  landRatio: number; // 0.25 .. 0.75
  seed: number;
  playerCount: number;
  theme: MapTheme;
  symmetric?: boolean;
  name?: string;
}): MapDefinition {
  const { width, height, landRatio, seed, playerCount, theme, symmetric = false, name } = options;
  const tiles = createEmptyGrid(width, height, 'water');
  const rng = mulberry32(seed);
  const threshold = 1 - Math.max(0.2, Math.min(0.8, landRatio));

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const nx = symmetric && x >= width / 2 ? (width - 1 - x) / width : x / width;
      const ny = y / height;
      const edgeDist = Math.min(x, width - 1 - x, y, height - 1 - y) / Math.min(width, height);
      const edgeFalloff = Math.min(1, edgeDist * 4.2);
      const n = fbm2D(nx * 5.2 + 10, ny * 5.2 + 10, seed, 3) * 0.78 + edgeFalloff * 0.28;
      tiles[y][x] = n >= threshold ? 'land' : 'water';
    }
  }

  // Place player spawns evenly around land tiles
  const landCoords: { x: number; y: number }[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (tiles[y][x] === 'land') landCoords.push({ x, y });
    }
  }

  // Ensure enough land exists
  if (landCoords.length < playerCount * 9) {
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        tiles[y][x] = 'land';
        landCoords.push({ x, y });
      }
    }
  }

  const spawns: MapPlayerSpawn[] = [];
  const angleStep = (Math.PI * 2) / Math.max(1, playerCount);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const rx = width * 0.34;
  const ry = height * 0.34;

  for (let i = 0; i < playerCount; i++) {
    const angle = angleStep * i + Math.PI * 0.25;
    const tx = Math.max(2, Math.min(width - 3, Math.round(cx + Math.cos(angle) * rx)));
    const ty = Math.max(2, Math.min(height - 3, Math.round(cy + Math.sin(angle) * ry)));

    // Stamp a 3x3 starting island blob around each spawn
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const sx = tx + dx;
        const sy = ty + dy;
        if (sx > 0 && sx < width - 1 && sy > 0 && sy < height - 1) {
          tiles[sy][sx] = 'land';
        }
      }
    }
    spawns.push({ playerSlot: i + 1, x: tx, y: ty });
  }

  // Place a few neutral rooks away from spawns
  const neutralPieces: { type: 'rook'; x: number; y: number }[] = [];
  const targetNeutrals = Math.max(2, Math.floor((width * height) / 70));
  for (let tries = 0; tries < 200 && neutralPieces.length < targetNeutrals; tries++) {
    const x = 1 + Math.floor(rng() * (width - 2));
    const y = 1 + Math.floor(rng() * (height - 2));
    if (tiles[y][x] !== 'land') continue;
    const nearSpawn = spawns.some((s) => Math.abs(s.x - x) <= 3 && Math.abs(s.y - y) <= 3);
    const nearOther = neutralPieces.some((p) => Math.abs(p.x - x) <= 3 && Math.abs(p.y - y) <= 3);
    if (!nearSpawn && !nearOther) {
      neutralPieces.push({ type: 'rook', x, y });
    }
  }

  return {
    id: `gen_${seed}_${width}x${height}`,
    name: name ?? `Island #${seed % 1000}`,
    description: `Generated ${width}×${height} ${theme} island map.`,
    theme,
    width,
    height,
    isBuiltin: false,
    tiles,
    spawns,
    neutralPieces,
    neutralBuildings: [],
  };
}

export function validateMapConnectivity(map: MapDefinition): {
  valid: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (map.spawns.length < 2) {
    warnings.push('Place at least 2 player start spawns.');
  }

  let landCount = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y][x] === 'land') landCount++;
    }
  }

  if (landCount < map.spawns.length * 4) {
    warnings.push('Not enough land tiles for starting territories.');
  }

  for (const sp of map.spawns) {
    if (sp.x < 0 || sp.x >= map.width || sp.y < 0 || sp.y >= map.height || map.tiles[sp.y][sp.x] !== 'land') {
      warnings.push(`Player ${sp.playerSlot} spawn must sit on land.`);
      continue;
    }

    // BFS connected land cluster size + check if cluster touches water (for docks/boats)
    const visited = new Set<string>();
    const queue: [number, number][] = [[sp.x, sp.y]];
    visited.add(`${sp.x},${sp.y}`);
    let touchesWater = false;

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue;
        const t = map.tiles[ny][nx];
        if (t === 'water') touchesWater = true;
        if (t === 'land') {
          const key = `${nx},${ny}`;
          if (!visited.has(key)) {
            visited.add(key);
            queue.push([nx, ny]);
          }
        }
      }
    }

    if (visited.size < 4) {
      warnings.push(`Player ${sp.playerSlot}'s island has only ${visited.size} connected land tiles (need at least 4).`);
    } else if (!touchesWater && visited.size < landCount) {
      warnings.push(`Player ${sp.playerSlot}'s island is isolated without water access for docks.`);
    }
  }

  return { valid: warnings.length === 0, warnings };
}

export function encodeMapCode(map: MapDefinition): string {
  const json = JSON.stringify(map);
  const compressed = deflate(new TextEncoder().encode(json));
  let binary = '';
  for (let i = 0; i < compressed.length; i++) {
    binary += String.fromCharCode(compressed[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeMapCode(code: string): MapDefinition | null {
  try {
    const clean = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
    const binary = atob(clean + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const inflated = inflate(bytes);
    const parsed = JSON.parse(new TextDecoder().decode(inflated)) as MapDefinition;
    if (!parsed || !Array.isArray(parsed.tiles) || !Array.isArray(parsed.spawns)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
