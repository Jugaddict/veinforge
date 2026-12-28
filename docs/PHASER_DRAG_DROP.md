# Phaser drag-and-drop for inventory slots

## Core events
- `dragstart` / `GAMEOBJECT_DRAG_START`: bring to top, store origin slot
- `drag` / `GAMEOBJECT_DRAG`: setPosition(dragX, dragY)
- `drop` / `GAMEOBJECT_DROP`: validate target slot, swap or stack, snap to slot center
- `dragend` / `GAMEOBJECT_DRAG_END`: if !dropped, tween back to origin
- `dragenter` / `dragleave`: visual highlight on target slot

## Slot setup
- Each slot is a Zone or Container with `setInteractive({ dropZone: true })` or `input.dropZone = true`
- Item icons are separate interactive GameObjects with `setDraggable(true)`
- Store slot index and item data on the GameObject via `setData`

## Thresholds
- `this.input.dragDistanceThreshold = 8` so clicks don't start accidental drags

## Invalid drop
- On dragend if !dropped, restore original position (or tween)
- Never mutate inventory data until a valid drop is confirmed

## Screen-space
- Parent inventory container has `setScrollFactor(0)` and high depth so it stays fixed while the free-roam camera moves

Apply this exact pattern in the inventory implementation.
