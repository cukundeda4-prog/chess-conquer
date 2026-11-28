export interface Camera {
  x: number; // world center x (in world pixels)
  y: number; // world center y (in world pixels)
  zoom: number;
}

export const TILE_SIZE = 52;

export function createFittedCamera(
  mapWidth: number,
  mapHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx = 80,
  verticalPaddingPx = paddingPx
): Camera {
  const worldW = mapWidth * TILE_SIZE;
  const worldH = mapHeight * TILE_SIZE;
  const padX = viewportWidth < 640 ? Math.min(paddingPx, 20) : paddingPx;
  const availW = Math.max(120, viewportWidth - padX * 2);
  const availH = Math.max(120, viewportHeight - verticalPaddingPx * 2);
  const zoom = Math.max(0.16, Math.min(1.6, Math.min(availW / worldW, availH / worldH)));
  return {
    x: worldW / 2,
    y: worldH / 2,
    zoom,
  };
}

export function screenToWorld(
  cam: Camera,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number
): { wx: number; wy: number } {
  const wx = (screenX - viewportWidth / 2) / cam.zoom + cam.x;
  const wy = (screenY - viewportHeight / 2) / cam.zoom + cam.y;
  return { wx, wy };
}

export function screenToTile(
  cam: Camera,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number
): { tx: number; ty: number } {
  const { wx, wy } = screenToWorld(cam, screenX, screenY, viewportWidth, viewportHeight);
  return {
    tx: Math.floor(wx / TILE_SIZE),
    ty: Math.floor(wy / TILE_SIZE),
  };
}

export function clampCamera(cam: Camera, mapWidth: number, mapHeight: number): Camera {
  const worldW = mapWidth * TILE_SIZE;
  const worldH = mapHeight * TILE_SIZE;
  return {
    x: Math.max(-TILE_SIZE * 2, Math.min(worldW + TILE_SIZE * 2, cam.x)),
    y: Math.max(-TILE_SIZE * 2, Math.min(worldH + TILE_SIZE * 2, cam.y)),
    zoom: Math.max(0.16, Math.min(2.6, cam.zoom)),
  };
}
