import { getItem } from '../data/items';
import { getStation } from '../data/stations';
import type { Inventory } from './Inventory';
import type { Workshop } from './Workshop';

export const PLACE_RANGE = 72;
export const PLACEABLE_STATIONS = ['furnace', 'forge', 'campfire'] as const;

export interface PlacedStation {
  id: string;
  stationId: string;
  x: number;
  y: number;
}

export interface PlacementResult {
  ok: boolean;
  message: string;
  station?: PlacedStation;
}

export function isPlaceableStation(id: string | undefined): boolean {
  return Boolean(id && (PLACEABLE_STATIONS as readonly string[]).includes(id) && getStation(id));
}

export class ClaimStations {
  private placed: PlacedStation[] = [];
  private nextId = 1;

  list(): PlacedStation[] {
    return this.placed.map((entry) => ({ ...entry }));
  }

  has(stationId: string): boolean {
    return this.placed.some((entry) => entry.stationId === stationId);
  }

  nearest(x: number, y: number, range = PLACE_RANGE): PlacedStation | undefined {
    let best: PlacedStation | undefined;
    let bestDist = range;
    for (const entry of this.placed) {
      const dist = Math.hypot(entry.x - x, entry.y - y);
      if (dist <= bestDist) {
        best = entry;
        bestDist = dist;
      }
    }
    return best;
  }

  placeFromInventory(
    inventory: Inventory,
    workshop: Workshop,
    stationId: string,
    x: number,
    y: number,
    playerX: number,
    playerY: number,
    blocked = false
  ): PlacementResult {
    if (!isPlaceableStation(stationId)) {
      return { ok: false, message: 'That kit is not a station you can set on the claim.' };
    }
    if (inventory.count(stationId) < 1) {
      return { ok: false, message: `Your pack has no ${getItem(stationId)?.name ?? stationId} to set down.` };
    }
    if (Math.hypot(x - playerX, y - playerY) > PLACE_RANGE) {
      return { ok: false, message: 'Too far. Set the station down within arm reach of the claim.' };
    }
    if (blocked) {
      return { ok: false, message: 'That ground is blocked. Pick open claim dirt for the station footing.' };
    }
    if (this.placed.some((entry) => Math.hypot(entry.x - x, entry.y - y) < 28)) {
      return { ok: false, message: 'Another station already occupies that footing.' };
    }
    if (!inventory.remove(stationId, 1)) {
      return { ok: false, message: `The ${getItem(stationId)?.name ?? stationId} would not leave the pack.` };
    }

    const station: PlacedStation = {
      id: `station-${this.nextId++}`,
      stationId,
      x,
      y
    };
    this.placed.push(station);
    workshop.unlock(stationId);
    workshop.select(stationId);
    const name = getStation(stationId)?.name ?? stationId;
    return {
      ok: true,
      station,
      message: `Set the ${name} on the claim. Firebox ready for a heat soak.`
    };
  }

  reset(): void {
    this.placed = [];
    this.nextId = 1;
  }
}
