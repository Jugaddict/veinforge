# Next implementation priorities (from research)

## Performance (all systems)
- Viewport / offscreen culling is the highest-impact optimization for large free-roam worlds and 5k entities.
- Prefer Phaser WebGL renderer.
- Use texture atlases + sprite batching so shared materials collapse to few draw calls.
- Object pooling and zero per-frame allocations in hot loops.
- Terrain as Phaser tilemap layers (automatic culling).

## Factory logistics (Satisfactory-inspired)
- Support both manifolds and simple load balancing.
- Plan for dedicated logistics layers/floors (belts can run under or above machines).
- Backpressure: machines stop cleanly when outputs are full.
- Grid-aligned placement for future expansion.

## World
- Keep multi-octave fbm biomes + deterministic vein clusters.
- Larger free-roam maps with chunk or view culling.

## Movement
- Free X/Y momentum, camera follow, obstacle collision. No side-scroller gravity.

These are now standing direction for the worker bots.
