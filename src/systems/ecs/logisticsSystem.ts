import type { FactoryWorld } from './FactoryWorld';
import {
  BELT_END,
  BELT_SLOTS,
  BELT_SPACING,
  BELT_SPEED,
  BELT_TICKS_PER_TILE,
  BalanceMode,
  EntityKind,
  INSERT_POS,
  ItemId,
  MANIFOLD_ORDER,
  MAX_TUNNEL_SLOTS,
  SPLITTER_OUTPUTS,
  UndergroundRole,
  isTransportKind,
} from './factoryConstants';

/** Advance underground tunnel waits and emit items at paired exits. */
export function undergroundSystem(world: FactoryWorld) {
  const c = world.c;
  for (let i = 0; i < c.ugEntryCount; i++) {
    const id = c.ugEntries[i];
    if (!world.isAlive(id)) continue;
    const n = c.ugTunCount[id];
    if (n === 0) continue;
    const base = id * MAX_TUNNEL_SLOTS;
    for (let s = 0; s < n; s++) {
      if (c.ugTunWait[base + s] > 0) c.ugTunWait[base + s]--;
    }
    const pair = c.ugPair[id];
    if (pair < 0) continue;
    while (c.ugTunCount[id] > 0 && c.ugTunWait[base] === 0) {
      const item = c.ugTunItem[base];
      if (!world.beltCanAccept(pair, 0)) {
        c.beltStalled[id] = 1;
        break;
      }
      world.beltInsert(pair, item, 0);
      const left = c.ugTunCount[id] - 1;
      for (let s = 0; s < left; s++) {
        c.ugTunItem[base + s] = c.ugTunItem[base + s + 1];
        c.ugTunWait[base + s] = c.ugTunWait[base + s + 1];
      }
      c.ugTunCount[id] = left;
      world.wakeBelt(pair);
    }
  }
}

/** Move belt/splitter/underground items and hand off downstream. */
export function logisticsSystem(world: FactoryWorld) {
  const c = world.c;
  const n = c.beltOrderCount;
  for (let i = 0; i < n; i++) {
    const id = c.beltOrder[i];
    if (!world.isAlive(id)) continue;
    if (c.beltCount[id] === 0) {
      c.beltStalled[id] = 0;
      c.beltAwake[id] = 0;
      continue;
    }
    advanceBelt(world, id);
  }
  world.compactAwakeBelts();
}

/** Pull items into mergers with round-robin or manifold priority. */
export function mergerSystem(world: FactoryWorld) {
  const c = world.c;
  for (let id = 0; id < world.slotCount; id++) {
    if (!c.alive[id] || c.kind[id] !== EntityKind.Merger) continue;
    tryMergerPull(world, id);
  }
}

function advanceBelt(world: FactoryWorld, id: number) {
  const c = world.c;
  const base = id * BELT_SLOTS;
  let stalled = 0;
  let s = 0;
  const count = Math.min(c.beltCount[id], BELT_SLOTS);
  if (c.beltCount[id] !== count) c.beltCount[id] = count;

  while (s < c.beltCount[id]) {
    const pos = c.beltPos[base + s];
    let limit = BELT_END;
    if (s > 0) limit = c.beltPos[base + s - 1] - BELT_SPACING;
    let nextPos = pos + BELT_SPEED;
    if (nextPos > limit) nextPos = limit;

    if (s === 0 && nextPos >= BELT_END - 1e-6) {
      if (tryHandoff(world, id)) {
        world.removeBeltSlot(id, 0);
        continue;
      }
      nextPos = Math.min(limit, BELT_END);
      if (nextPos <= pos + 1e-8) stalled = 1;
    } else if (nextPos <= pos + 1e-8 && s > 0) {
      stalled = 1;
    }

    c.beltPos[base + s] = nextPos;
    s++;
  }

  c.beltStalled[id] = stalled;
  if (c.beltCount[id] > 0) world.wakeBelt(id);
}

function tryHandoff(world: FactoryWorld, id: number): boolean {
  const c = world.c;
  const kind = c.kind[id];
  if (kind === EntityKind.Splitter) return trySplitterHandoff(world, id);
  if (kind === EntityKind.UndergroundBelt && c.ugRole[id] === UndergroundRole.In) {
    return tryTunnelEnter(world, id);
  }
  const next = c.beltNext[id];
  if (next < 0 || !world.isAlive(next) || !isTransportKind(c.kind[next])) return false;
  if (c.kind[next] === EntityKind.Merger) return false;
  const item = c.beltItem[id * BELT_SLOTS];
  if (!world.beltCanAccept(next, 0)) return false;
  world.beltInsert(next, item, 0);
  return true;
}

function trySplitterHandoff(world: FactoryWorld, id: number): boolean {
  const c = world.c;
  const item = c.beltItem[id * BELT_SLOTS];
  const base = id * SPLITTER_OUTPUTS;
  if (c.splitMode[id] === BalanceMode.Manifold) {
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      const dest = c.splitOut[base + MANIFOLD_ORDER[i]];
      if (dest < 0 || !world.isAlive(dest) || !isTransportKind(c.kind[dest])) continue;
      if (!world.beltCanAccept(dest, 0)) continue;
      world.beltInsert(dest, item, 0);
      return true;
    }
    return false;
  }
  const start = c.splitCursor[id] % SPLITTER_OUTPUTS;
  for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
    const index = (start + i) % SPLITTER_OUTPUTS;
    const dest = c.splitOut[base + index];
    if (dest < 0 || !world.isAlive(dest) || !isTransportKind(c.kind[dest])) continue;
    if (!world.beltCanAccept(dest, 0)) continue;
    world.beltInsert(dest, item, 0);
    c.splitCursor[id] = (index + 1) % SPLITTER_OUTPUTS;
    return true;
  }
  return false;
}

function tryMergerPull(world: FactoryWorld, id: number) {
  const c = world.c;
  if (!world.beltCanAccept(id, INSERT_POS) && c.beltCount[id] >= BELT_SLOTS) return;
  const base = id * SPLITTER_OUTPUTS;
  if (c.mergeMode[id] === BalanceMode.Manifold) {
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      if (pullMergerInput(world, id, c.mergeIn[base + MANIFOLD_ORDER[i]])) return;
    }
    return;
  }
  const start = c.mergeCursor[id] % SPLITTER_OUTPUTS;
  for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
    const index = (start + i) % SPLITTER_OUTPUTS;
    if (pullMergerInput(world, id, c.mergeIn[base + index])) {
      c.mergeCursor[id] = (index + 1) % SPLITTER_OUTPUTS;
      return;
    }
  }
}

function pullMergerInput(world: FactoryWorld, id: number, src: number): boolean {
  if (src < 0 || !world.isAlive(src) || !isTransportKind(world.c.kind[src])) return false;
  if (!world.beltCanAccept(id, INSERT_POS)) return false;
  const item = world.beltExtract(src, ItemId.None);
  if (item === ItemId.None) return false;
  world.beltInsert(id, item, INSERT_POS);
  world.wakeBelt(src);
  return true;
}

function tryTunnelEnter(world: FactoryWorld, id: number): boolean {
  const c = world.c;
  const pair = c.ugPair[id];
  if (pair < 0) return false;
  const span = c.ugSpan[id];
  const cap = world.tunnelCapacity(span);
  if (c.ugTunCount[id] >= cap) return false;
  const item = c.beltItem[id * BELT_SLOTS];
  const slot = c.ugTunCount[id];
  const base = id * MAX_TUNNEL_SLOTS;
  c.ugTunItem[base + slot] = item;
  c.ugTunWait[base + slot] = span * BELT_TICKS_PER_TILE;
  c.ugTunCount[id] = slot + 1;
  world.wakeBelt(id);
  world.wakeBelt(pair);
  return true;
}
