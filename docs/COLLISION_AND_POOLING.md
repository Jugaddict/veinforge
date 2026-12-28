# Axis-separated tilemap collision & object pooling

## Collision (free-roam top-down)
- Prefer Phaser Arcade Physics + TilemapLayer collision for most solid tiles.
- For custom feel (corner sliding without snagging): implement axis-separated resolution in movementSim:
  1. Resolve X movement against solid tiles, then Y (or vice-versa based on dominant velocity).
  2. On partial overlap, push out on the resolving axis and zero only that axis velocity.
  3. Small bias or rounding so grazing corners slides instead of stops.
  4. Clamp delta and use continuous checks for high-speed anti-tunneling.
- Mark solid tiles via setCollision / setCollisionByProperty. Use getTileAt for manual checks if needed.
- Avoid full Matter.js conversion unless slopes become required later (keep simpler for now).

## Object pooling
- Use Phaser Groups with maxSize for frequently spawned effects (dust, ripples, particles, item drops).
- Pattern: getFirstDead(true) or get(), setActive(true)/setVisible(true), reset state, later setActive(false)/setVisible(false).
- Disable physics bodies on inactive pooled objects.
- Pre-warm pools on scene start. Cap size so GC stays quiet.
- Never create/destroy GameObjects inside update loops.

These are now required for Movement and Factory hot paths.
