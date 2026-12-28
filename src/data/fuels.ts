export interface Fuel {
  id: string;
  name: string;
  heat: number;
}

/** Burn heat in °C before a station cap is applied. */
export const fuels: Record<string, Fuel> = {
  wood: { id: 'wood', name: 'wood', heat: 550 },
  charcoal: { id: 'charcoal', name: 'charcoal', heat: 1100 },
  coal: { id: 'coal', name: 'coal', heat: 1400 }
};

export const fuelCatalog: Fuel[] = Object.values(fuels);

export function getFuel(id: string): Fuel | undefined {
  return fuels[id];
}

export function isFuel(id: string): boolean {
  return Boolean(fuels[id]);
}
