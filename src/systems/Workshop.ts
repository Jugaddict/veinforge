import { getFuel, isFuel } from '../data/fuels';
import { getStation, STARTER_STATIONS } from '../data/stations';
import type { Inventory } from './Inventory';

export interface WorkshopResult {
  success: boolean;
  message: string;
}

export class Workshop {
  private owned = new Set<string>(STARTER_STATIONS);
  private selectedId = 'workbench';
  private fuelId?: string;
  private charges = 0;

  static starter(): Workshop {
    return new Workshop();
  }

  ownedStations(): string[] {
    return [...this.owned];
  }

  owns(id: string): boolean {
    return this.owned.has(id);
  }

  unlock(id: string): boolean {
    if (!getStation(id)) return false;
    this.owned.add(id);
    return true;
  }

  select(id: string): WorkshopResult {
    const station = getStation(id);
    if (!station) {
      return { success: false, message: 'That station is cold iron. The shop floor is not ready.' };
    }
    if (!this.owned.has(id)) {
      return { success: false, message: `No ${station.name} on the shop floor yet. Build it before you can run that heat soak.` };
    }
    this.selectedId = id;
    return { success: true, message: `Station locked in: ${station.name}. Firebox ${this.heat()} / ${station.maxHeat} C.` };
  }

  getSelectedId(): string {
    return this.selectedId;
  }

  getSelectedName(): string {
    return getStation(this.selectedId)?.name ?? this.selectedId;
  }

  getFuelId(): string | undefined {
    return this.charges > 0 ? this.fuelId : undefined;
  }

  getCharges(): number {
    return this.charges;
  }

  heat(): number {
    const station = getStation(this.selectedId);
    if (!station || station.maxHeat <= 0) return 0;
    if (!this.fuelId || this.charges <= 0) return 0;
    const fuel = getFuel(this.fuelId);
    if (!fuel) return 0;
    return Math.min(station.maxHeat, fuel.heat);
  }

  maxHeat(): number {
    return getStation(this.selectedId)?.maxHeat ?? 0;
  }

  addFuel(inventory: Inventory, fuelId: string): WorkshopResult {
    const station = getStation(this.selectedId);
    if (!station) {
      return { success: false, message: 'That station is cold iron. The shop floor is not ready.' };
    }
    if (station.maxHeat <= 0) {
      return { success: false, message: `A ${station.name} has no firebox to feed.` };
    }
    if (!isFuel(fuelId)) {
      return { success: false, message: `${fuelId.replace(/_/g, ' ')} will not burn in this firebox.` };
    }
    if (inventory.count(fuelId) < 1) {
      return { success: false, message: `Hopper short: no ${getFuel(fuelId)?.name ?? fuelId} left to charge the firebox.` };
    }
    if (this.charges > 0 && this.fuelId && this.fuelId !== fuelId) {
      return {
        success: false,
        message: `The ${station.name} firebox is already burning ${getFuel(this.fuelId)?.name ?? this.fuelId}. Let that charge finish.`
      };
    }

    inventory.remove(fuelId, 1);
    this.fuelId = fuelId;
    this.charges += 1;
    const heat = this.heat();
    return {
      success: true,
      message: `Firebox charged with ${getFuel(fuelId)?.name ?? fuelId}. ${station.name} heat soak ${heat} / ${station.maxHeat} C.`
    };
  }

  consumeCharge(): boolean {
    if (this.charges <= 0) return false;
    this.charges -= 1;
    if (this.charges <= 0) {
      this.charges = 0;
      this.fuelId = undefined;
    }
    return true;
  }

  needsFuel(minHeat: number): boolean {
    return minHeat > 0;
  }

  coldMessage(): string {
    const station = getStation(this.selectedId);
    const name = station?.name ?? 'workstation';
    if (!station || station.maxHeat <= 0) {
      return `This work needs heat. The ${name} has no firebox for a heat soak.`;
    }
    return `Under-fueled firebox. The ${name} is cold. Feed wood, charcoal, or coal before this heat soak.`;
  }
}
