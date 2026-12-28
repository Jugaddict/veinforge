# ECS architecture for Veinforge

## Why
- Target 5k+ factory + world entities requires cache-friendly iteration.
- SoA (Struct of Arrays) / archetype layouts beat OOP object graphs for tight simulation loops.
- Phaser 4 already uses bitECS internally for Game Objects; we can mirror that for simulation.

## Recommended approach
- Keep Phaser GameObjects as pure renderers (pooled sprites, atlases, culling).
- Drive simulation with a lightweight SoA ECS:
  - Entities = integer IDs
  - Components = typed arrays (position, velocity, beltItem, machineState, etc.)
  - Systems = pure functions that iterate matching component sets (movement, belt tick, machine process, culling)
- Prefer existing SoA patterns already in Factory; formalize them into named components + systems.
- Libraries to consider (no hard dependency yet): bitECS, ecsia, or a minimal custom SoA layer.

## Integration rules
- Zero per-frame allocations in system loops.
- Systems read/write component arrays directly.
- Viewport culling remains a system that sets a Visible component or flag.
- Free-roam X/Y plane only; no side-scroller assumptions.

## Priority
Apply first to Factory ticking (belts, machines, items) and World entity updates (veins, props). Movement can stay custom until the core loop is stable.

This is standing direction for Factory and World agents.
