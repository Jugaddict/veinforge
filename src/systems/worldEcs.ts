/** Lightweight SoA ECS for free-roam world entities. Tilemap terrain stays separate. */

import type { WorldData } from './worldData';

export const WorldEntityKind = {
  Vein: 1,
  Salvage: 2,
  DropPod: 3,
  Decoration: 4,
  Landmark: 5
} as const;

export type WorldEntityKind = (typeof WorldEntityKind)[keyof typeof WorldEntityKind];

export interface WorldViewBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface NearestEntityHit {
  id: number;
  kind: WorldEntityKind;
  x: number;
  y: number;
  distance: number;
}

const INITIAL_CAPACITY = 256;

export class WorldEntityStore {
  count = 0;
  capacity = 0;

  kind: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  x: Float32Array<ArrayBufferLike> = new Float32Array(0);
  y: Float32Array<ArrayBufferLike> = new Float32Array(0);
  radius: Float32Array<ArrayBufferLike> = new Float32Array(0);
  tier: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  remaining: Float32Array<ArrayBufferLike> = new Float32Array(0);
  maxYield: Float32Array<ArrayBufferLike> = new Float32Array(0);
  active: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  visible: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  spriteIndex: Int32Array<ArrayBufferLike> = new Int32Array(0);

  readonly ids: string[] = [];
  readonly nodeIndexById = new Map<string, number>();
  readonly salvageIndexById = new Map<string, number>();

  readonly nearestScratch: NearestEntityHit = {
    id: -1,
    kind: WorldEntityKind.Vein,
    x: 0,
    y: 0,
    distance: Number.POSITIVE_INFINITY
  };

  constructor() {
    this.ensureCapacity(INITIAL_CAPACITY);
  }

  clear(): void {
    this.count = 0;
    this.ids.length = 0;
    this.nodeIndexById.clear();
    this.salvageIndexById.clear();
  }

  loadWorld(data: WorldData): void {
    this.clear();
    for (let i = 0; i < data.nodes.length; i++) {
      const node = data.nodes[i]!;
      const id = this.alloc(WorldEntityKind.Vein, node.id, node.x, node.y, 14, node.minToolTier, node.remaining, node.maxYield);
      this.nodeIndexById.set(node.id, id);
    }
    for (let i = 0; i < data.salvage.length; i++) {
      const prop = data.salvage[i]!;
      const kind = prop.kind === 'drop_pod' ? WorldEntityKind.DropPod : WorldEntityKind.Salvage;
      const id = this.alloc(kind, prop.id, prop.x, prop.y, 12, 0, 1, 1);
      this.salvageIndexById.set(prop.id, id);
    }
    for (let i = 0; i < data.decorations.length; i++) {
      const deco = data.decorations[i]!;
      this.alloc(WorldEntityKind.Decoration, deco.id, deco.x, deco.y, 10, 0, 1, 1);
    }
    for (let i = 0; i < data.landmarks.length; i++) {
      const landmark = data.landmarks[i]!;
      this.alloc(WorldEntityKind.Landmark, landmark.id, landmark.x, landmark.y, 16, 0, 1, 1);
    }
  }

  setSpriteIndex(entityId: number, spriteIndex: number): void {
    if (entityId < 0 || entityId >= this.count) return;
    this.spriteIndex[entityId] = spriteIndex;
  }

  setVeinRemaining(nodeId: string, remaining: number): void {
    const id = this.nodeIndexById.get(nodeId);
    if (id === undefined) return;
    this.remaining[id] = remaining;
    if (remaining <= 0) this.active[id] = 0;
  }

  deactivateSalvage(propId: string): void {
    const id = this.salvageIndexById.get(propId);
    if (id === undefined) return;
    this.active[id] = 0;
    this.visible[id] = 0;
    this.remaining[id] = 0;
  }

  private alloc(
    kind: WorldEntityKind,
    id: string,
    x: number,
    y: number,
    radius: number,
    tier: number,
    remaining: number,
    maxYield: number
  ): number {
    this.ensureCapacity(this.count + 1);
    const entityId = this.count++;
    this.kind[entityId] = kind;
    this.x[entityId] = x;
    this.y[entityId] = y;
    this.radius[entityId] = radius;
    this.tier[entityId] = tier;
    this.remaining[entityId] = remaining;
    this.maxYield[entityId] = maxYield;
    this.active[entityId] = remaining > 0 ? 1 : 0;
    this.visible[entityId] = 1;
    this.spriteIndex[entityId] = -1;
    this.ids[entityId] = id;
    return entityId;
  }

  private ensureCapacity(needed: number): void {
    if (needed <= this.capacity) return;
    let cap = Math.max(INITIAL_CAPACITY, this.capacity);
    while (cap < needed) cap *= 2;
    this.kind = growU8(this.kind, cap);
    this.x = growF32(this.x, cap);
    this.y = growF32(this.y, cap);
    this.radius = growF32(this.radius, cap);
    this.tier = growU8(this.tier, cap);
    this.remaining = growF32(this.remaining, cap);
    this.maxYield = growF32(this.maxYield, cap);
    this.active = growU8(this.active, cap);
    this.visible = growU8(this.visible, cap);
    this.spriteIndex = growI32(this.spriteIndex, cap, -1);
    this.capacity = cap;
  }
}

export function cullWorldEntities(store: WorldEntityStore, view: WorldViewBounds): { visible: number; culled: number } {
  let visible = 0;
  let culled = 0;
  const n = store.count;
  for (let i = 0; i < n; i++) {
    if (store.active[i] === 0) {
      store.visible[i] = 0;
      culled++;
      continue;
    }
    const onScreen =
      store.x[i]! >= view.left &&
      store.x[i]! <= view.right &&
      store.y[i]! >= view.top &&
      store.y[i]! <= view.bottom;
    store.visible[i] = onScreen ? 1 : 0;
    if (onScreen) visible++;
    else culled++;
  }
  return { visible, culled };
}

export function findNearestWorldEntity(
  store: WorldEntityStore,
  x: number,
  y: number,
  maxDistance: number,
  kindMask: number
): NearestEntityHit | undefined {
  const hit = store.nearestScratch;
  hit.id = -1;
  hit.distance = maxDistance;
  const n = store.count;
  for (let i = 0; i < n; i++) {
    if (store.active[i] === 0) continue;
    const kind = store.kind[i]!;
    if ((kindMask & (1 << kind)) === 0) continue;
    const dx = store.x[i]! - x;
    const dy = store.y[i]! - y;
    const dist = Math.hypot(dx, dy);
    if (dist <= hit.distance) {
      hit.id = i;
      hit.kind = kind as WorldEntityKind;
      hit.x = store.x[i]!;
      hit.y = store.y[i]!;
      hit.distance = dist;
    }
  }
  return hit.id >= 0 ? hit : undefined;
}

export const INTERACT_VEIN_MASK = 1 << WorldEntityKind.Vein;
export const INTERACT_SALVAGE_MASK = (1 << WorldEntityKind.Salvage) | (1 << WorldEntityKind.DropPod);

function growU8(src: Uint8Array<ArrayBufferLike>, cap: number): Uint8Array<ArrayBufferLike> {
  const next = new Uint8Array(cap);
  next.set(src);
  return next;
}

function growF32(src: Float32Array<ArrayBufferLike>, cap: number): Float32Array<ArrayBufferLike> {
  const next = new Float32Array(cap);
  next.set(src);
  return next;
}

function growI32(src: Int32Array<ArrayBufferLike>, cap: number, fill = 0): Int32Array<ArrayBufferLike> {
  const next = new Int32Array(cap);
  if (fill !== 0) next.fill(fill);
  next.set(src);
  return next;
}
