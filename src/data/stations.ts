export interface Station {
  id: string;
  name: string;
  maxHeat: number;
}

export const stations: Record<string, Station> = {
  hands: { id: 'hands', name: 'bare hands', maxHeat: 0 },
  workbench: { id: 'workbench', name: 'workbench', maxHeat: 0 },
  campfire: { id: 'campfire', name: 'campfire', maxHeat: 600 },
  furnace: { id: 'furnace', name: 'furnace', maxHeat: 1200 },
  forge: { id: 'forge', name: 'forge', maxHeat: 1450 },
  blast_furnace: { id: 'blast_furnace', name: 'blast furnace', maxHeat: 1650 }
};

export const STARTER_STATIONS = ['hands', 'workbench', 'campfire'] as const;

export const stationCatalog: Station[] = Object.values(stations);

export function getStation(id: string): Station | undefined {
  return stations[id];
}
