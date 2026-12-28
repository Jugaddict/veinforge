export interface Station {
  id: string;
  name: string;
  maxHeat: number;
}

export const stations: Record<string, Station> = {
  campfire: { id: 'campfire', name: 'campfire', maxHeat: 600 },
  furnace: { id: 'furnace', name: 'furnace', maxHeat: 1200 },
  forge: { id: 'forge', name: 'forge', maxHeat: 1450 },
  blast_furnace: { id: 'blast_furnace', name: 'blast furnace', maxHeat: 1650 }
};

export const stationCatalog: Station[] = Object.values(stations);

export function getStation(id: string): Station | undefined {
  return stations[id];
}
