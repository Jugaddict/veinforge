# Phaser input gestures for free-roam

## Keyboard (WASD + arrows)
- `this.wasd = this.input.keyboard.addKeys('W,A,S,D')`
- `this.cursors = this.input.keyboard.createCursorKeys()`
- Poll in update: if (wasd.A.isDown || cursors.left.isDown) apply left momentum
- Shift for sprint, Space or E for interact/mine
- Capture keys so browser doesn't scroll: `this.input.keyboard.addCapture('W,A,S,D,SPACE')`

## Pointer (mouse / touch)
- Click on interactive object: `pointerdown` for mine / salvage / place
- World position under pointer: `this.cameras.main.getWorldPoint(pointer.x, pointer.y)`
- Distinguish click vs drag: set `this.input.dragDistanceThreshold = 8` and `dragTimeThreshold = 150`
- Hold for continuous mining: track pointerdown time or use a held flag

## Camera
- Camera follows player with smooth lerp (already planned)
- Optional middle-mouse or edge pan for temporary free look (keep simple for first version)

## Interaction priority
- Screen-space UI (inventory, hotbar) consumes input first (`setScrollFactor(0)`, high depth, stopPropagation if needed)
- World interactions only when pointer is not over UI

Apply these patterns in Movement (controls) and Crafting (interact / mine / inventory toggle).
