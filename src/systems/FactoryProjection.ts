import { TILE_SIZE } from './worldData';

export type ProjectionMode = 'topdown' | 'isometric';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ScreenBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface FactoryProjection {
  mode: ProjectionMode;
  tileSize: number;
  tileWidth: number;
  tileHeight: number;
  tileToScreen(tileX: number, tileY: number): ScreenPoint;
  screenToTile(screenX: number, screenY: number): ScreenPoint;
  tileBounds(tileX: number, tileY: number): ScreenBounds;
  depth(tileX: number, tileY: number): number;
}

export function createFactoryProjection(
  mode: ProjectionMode = 'topdown',
  tileSize = TILE_SIZE,
): FactoryProjection {
  if (mode === 'isometric') {
    const tileWidth = tileSize;
    const tileHeight = tileSize / 2;
    return {
      mode,
      tileSize,
      tileWidth,
      tileHeight,
      tileToScreen(tileX, tileY) {
        return {
          x: (tileX - tileY) * (tileWidth / 2),
          y: (tileX + tileY) * (tileHeight / 2),
        };
      },
      screenToTile(screenX, screenY) {
        const a = screenX / (tileWidth / 2);
        const b = screenY / (tileHeight / 2);
        return {
          x: (a + b) / 2,
          y: (b - a) / 2,
        };
      },
      tileBounds(tileX, tileY) {
        const origin = this.tileToScreen(tileX, tileY);
        return {
          left: origin.x - tileWidth / 2,
          top: origin.y,
          right: origin.x + tileWidth / 2,
          bottom: origin.y + tileHeight,
        };
      },
      depth(tileX, tileY) {
        return tileX + tileY;
      },
    };
  }

  return {
    mode: 'topdown',
    tileSize,
    tileWidth: tileSize,
    tileHeight: tileSize,
    tileToScreen(tileX, tileY) {
      return { x: tileX * tileSize, y: tileY * tileSize };
    },
    screenToTile(screenX, screenY) {
      return { x: screenX / tileSize, y: screenY / tileSize };
    },
    tileBounds(tileX, tileY) {
      const left = tileX * tileSize;
      const top = tileY * tileSize;
      return { left, top, right: left + tileSize, bottom: top + tileSize };
    },
    depth(_tileX, tileY) {
      return tileY;
    },
  };
}

export function boundsOverlap(a: ScreenBounds, b: ScreenBounds): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function tileScreenX(projection: FactoryProjection, tileX: number, tileY: number): number {
  if (projection.mode === 'isometric') return (tileX - tileY) * (projection.tileWidth / 2);
  return tileX * projection.tileSize;
}

export function tileScreenY(projection: FactoryProjection, tileX: number, tileY: number): number {
  if (projection.mode === 'isometric') return (tileX + tileY) * (projection.tileHeight / 2);
  return tileY * projection.tileSize;
}

export function tileVisible(
  projection: FactoryProjection,
  tileX: number,
  tileY: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  const x = tileScreenX(projection, tileX, tileY);
  const y = tileScreenY(projection, tileX, tileY);
  if (projection.mode === 'isometric') {
    const halfW = projection.tileWidth / 2;
    return x + halfW > left && x - halfW < right && y + projection.tileHeight > top && y < bottom;
  }
  return x + projection.tileSize > left && x < right && y + projection.tileSize > top && y < bottom;
}
