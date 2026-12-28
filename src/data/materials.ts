export interface Material {
  id: string;
  hardness: number;
  meltingPoint: number;
  tags: string[];
}

export const materials: Record<string, Material> = {
  copper_ore: { id: 'copper_ore', hardness: 3, meltingPoint: 1085, tags: ['ore', 'metal'] },
  tin_ore: { id: 'tin_ore', hardness: 1.5, meltingPoint: 232, tags: ['ore', 'metal'] },
  copper: { id: 'copper', hardness: 3, meltingPoint: 1085, tags: ['metal'] },
  tin: { id: 'tin', hardness: 1.5, meltingPoint: 232, tags: ['metal'] },
  bronze: { id: 'bronze', hardness: 4, meltingPoint: 950, tags: ['alloy', 'metal'] },
  wood: { id: 'wood', hardness: 2, meltingPoint: 0, tags: ['organic', 'fuel'] }
};
