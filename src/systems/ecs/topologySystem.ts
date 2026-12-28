import type { FactoryWorld } from './FactoryWorld';
import {
  DX,
  DY,
  EntityKind,
  Layer,
  UndergroundRole,
  isTransportKind,
  packCoord,
} from './factoryConstants';

/** Rebuild belt links, splitter/merger ports, inserter targets, and underground pairs. */
export function topologySystem(world: FactoryWorld) {
  if (!world.topologyDirty) return;
  pairUndergrounds(world);
  const n = world.slotCount;
  const c = world.c;
  for (let id = 0; id < n; id++) {
    if (!c.alive[id]) continue;
    const facing = c.dir[id];
    const layer = c.layer[id];
    const nx = c.posX[id] + DX[facing];
    const ny = c.posY[id] + DY[facing];
    const ahead = world.grid.get(packCoord(nx, ny, layer)) ?? -1;
    if (c.kind[id] === EntityKind.Belt || c.kind[id] === EntityKind.Merger) {
      c.beltNext[id] = ahead >= 0 && world.isAlive(ahead) && isTransportKind(c.kind[ahead]) ? ahead : -1;
      if (c.kind[id] === EntityKind.Merger) world.bindMergerInputs(id);
    } else if (c.kind[id] === EntityKind.Splitter) {
      world.bindSplitterOutputs(id);
    } else if (c.kind[id] === EntityKind.UndergroundBelt) {
      if (c.ugRole[id] === UndergroundRole.Out) {
        c.beltNext[id] = ahead >= 0 && world.isAlive(ahead) && isTransportKind(c.kind[ahead]) ? ahead : -1;
      } else {
        c.beltNext[id] = c.ugPair[id];
      }
    } else if (c.kind[id] === EntityKind.Inserter) {
      const back = facing ^ 2;
      const px = c.posX[id] + DX[back];
      const py = c.posY[id] + DY[back];
      c.insDrop[id] = ahead >= 0 && world.isAlive(ahead) ? ahead : -1;
      const pickup = world.grid.get(packCoord(px, py, layer)) ?? -1;
      c.insPickup[id] = pickup >= 0 && world.isAlive(pickup) ? pickup : -1;
    }
  }
  rebuildBeltOrder(world);
  rebuildUndergroundEntries(world);
  world.topologyDirty = false;
}

function pairUndergrounds(world: FactoryWorld) {
  world.grid.forEach((id, key) => {
    if (id < 0) world.grid.delete(key);
  });
  const n = world.slotCount;
  const c = world.c;
  for (let id = 0; id < n; id++) {
    if (c.kind[id] !== EntityKind.UndergroundBelt) continue;
    c.ugPair[id] = -1;
    c.ugSpan[id] = 0;
  }
  for (let id = 0; id < n; id++) {
    if (!c.alive[id] || c.kind[id] !== EntityKind.UndergroundBelt || c.ugRole[id] !== UndergroundRole.In) continue;
    const facing = c.dir[id];
    const layer = c.layer[id];
    for (let dist = 1; dist <= world.undergroundMaxSpan + 1; dist++) {
      const tx = c.posX[id] + DX[facing] * dist;
      const ty = c.posY[id] + DY[facing] * dist;
      const other = world.grid.get(packCoord(tx, ty, layer)) ?? -1;
      if (other < 0) continue;
      if (!world.isAlive(other) || c.kind[other] !== EntityKind.UndergroundBelt) continue;
      if (c.ugRole[other] !== UndergroundRole.Out) continue;
      if (c.dir[other] !== facing) continue;
      if (c.layer[other] !== layer) continue;
      if (c.ugPair[other] >= 0) continue;
      c.ugPair[id] = other;
      c.ugPair[other] = id;
      c.ugSpan[id] = dist - 1;
      c.ugSpan[other] = dist - 1;
      for (let step = 1; step < dist; step++) {
        const mx = c.posX[id] + DX[facing] * step;
        const my = c.posY[id] + DY[facing] * step;
        const tunnelKey = packCoord(mx, my, Layer.Underground);
        if (!world.grid.has(tunnelKey)) world.grid.set(tunnelKey, -2);
      }
      break;
    }
  }
}

function rebuildUndergroundEntries(world: FactoryWorld) {
  let n = 0;
  const c = world.c;
  if (c.ugEntries.length < world.slotCount) {
    c.ugEntries = new Int32Array(new ArrayBuffer(Math.max(world.slotCount, c.capacity) * 4));
  }
  for (let id = 0; id < world.slotCount; id++) {
    if (c.alive[id] && c.kind[id] === EntityKind.UndergroundBelt && c.ugRole[id] === UndergroundRole.In) {
      c.ugEntries[n++] = id;
    }
  }
  c.ugEntryCount = n;
}

/** Downstream belts first so handoff sees space opened this tick. */
function rebuildBeltOrder(world: FactoryWorld) {
  const n = world.slotCount;
  const c = world.c;
  const indeg = c.scratchIndegFor(n);
  indeg.fill(0, 0, n);
  let beltTotal = 0;
  for (let id = 0; id < n; id++) {
    if (!c.alive[id] || !isTransportKind(c.kind[id])) continue;
    beltTotal++;
    addTransportOutIndegrees(world, id, indeg, n);
  }

  const queue = c.scratchQueueFor(n);
  let qh = 0;
  let qt = 0;
  for (let id = 0; id < n; id++) {
    if (c.alive[id] && isTransportKind(c.kind[id]) && indeg[id] === 0) queue[qt++] = id;
  }

  const upstreamFirst = c.scratchOrderFor(n);
  let ordered = 0;
  while (qh < qt) {
    const id = queue[qh++];
    upstreamFirst[ordered++] = id;
    qt = relaxTransportOut(world, id, indeg, queue, qt);
  }

  if (ordered < beltTotal) {
    for (let id = 0; id < n; id++) {
      if (!c.alive[id] || !isTransportKind(c.kind[id])) continue;
      let seen = false;
      for (let i = 0; i < ordered; i++) {
        if (upstreamFirst[i] === id) {
          seen = true;
          break;
        }
      }
      if (!seen) upstreamFirst[ordered++] = id;
    }
  }

  if (c.beltOrder.length < ordered) {
    c.beltOrder = new Int32Array(new ArrayBuffer(Math.max(ordered, c.capacity) * 4));
  }
  for (let i = 0; i < ordered; i++)     c.beltOrder[i] = upstreamFirst[ordered - 1 - i];
  c.beltOrderCount = ordered;
}

function addTransportOutIndegrees(world: FactoryWorld, id: number, indeg: Int32Array, n: number) {
  const c = world.c;
  if (c.kind[id] === EntityKind.Splitter) {
    const base = id * 3;
    for (let i = 0; i < 3; i++) {
      const next = c.splitOut[base + i];
      if (next >= 0 && next < n) indeg[next]++;
    }
    return;
  }
  const next = c.beltNext[id];
  if (next >= 0 && next < n) indeg[next]++;
}

function relaxTransportOut(
  world: FactoryWorld,
  id: number,
  indeg: Int32Array,
  queue: Int32Array,
  qt: number,
): number {
  const c = world.c;
  if (c.kind[id] === EntityKind.Splitter) {
    const base = id * 3;
    for (let i = 0; i < 3; i++) {
      const next = c.splitOut[base + i];
      if (next < 0) continue;
      indeg[next]--;
      if (indeg[next] === 0) queue[qt++] = next;
    }
    return qt;
  }
  const next = c.beltNext[id];
  if (next >= 0) {
    indeg[next]--;
    if (indeg[next] === 0) queue[qt++] = next;
  }
  return qt;
}
