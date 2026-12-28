# First-session hook & inventory UI

## First-session hook (Satisfactory-inspired)
- Spawn near a drop-pod / wreck with clear salvage.
- Objective sequence (screen-space HUD):
  1. Salvage the pod for starter materials.
  2. Mine nearby copper/tin vein.
  3. Place a basic crafting station / furnace.
  4. Craft the first tool or component under real-world rules (heat required for alloys).
- Keep objectives short and visible. Player can ignore them but they are the guided path.
- Industrial/grounded aesthetic for the pod and station.

## Inventory
- Fixed grid (e.g. 6x4 or 8x5) of slots.
- Each slot holds item id + stack count.
- Drag-and-drop between slots using Phaser input (drag start, drag, drop on zone).
- On drop: validate and swap or stack; reject invalid and tween back.
- Screen-fixed container (setScrollFactor(0)), high depth.
- Toggle with Tab or I. Show hotbar of first 8 slots always visible.
- Integrate with mining (add to inventory) and crafting stations (consume/produce).

These are now standing direction for Crafting and World agents.
