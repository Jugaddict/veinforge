import { describe, expect, it } from 'vitest';
import { Inventory } from '../src/systems/Inventory';

describe('inventory slot drag-and-drop data', () => {
  it('moves a stack into an empty slot only after a valid drop', () => {
    const bag = new Inventory();
    bag.add('wood', 4);
    const from = bag.getSlots().findIndex((slot) => slot?.id === 'wood');
    const empty = bag.getSlots().findIndex((slot) => !slot);
    const before = bag.getSlots();

    const invalid = bag.moveSlot(from, from);
    expect(invalid.ok).toBe(false);
    expect(bag.getSlots()).toEqual(before);

    const moved = bag.moveSlot(from, empty);
    expect(moved.ok).toBe(true);
    expect(moved.action).toBe('move');
    expect(bag.getSlot(from)).toBeNull();
    expect(bag.getSlot(empty)?.quantity).toBe(4);
    expect(bag.count('wood')).toBe(4);
  });

  it('merges matching stacks and swaps different items', () => {
    const bag = new Inventory();
    bag.place(0, 'clay', 3);
    bag.place(1, 'stone', 2);
    bag.place(2, 'clay', 2);
    const stone = 1;

    const merged = bag.moveSlot(2, 0);
    expect(merged.ok).toBe(true);
    expect(merged.action).toBe('merge');
    expect(bag.getSlot(0)?.quantity).toBe(5);
    expect(bag.count('clay')).toBe(5);

    const swapped = bag.moveSlot(stone, 0);
    expect(swapped.ok).toBe(true);
    expect(swapped.action).toBe('swap');
    expect(bag.getSlot(0)?.id).toBe('stone');
    expect(bag.getSlot(stone)?.id).toBe('clay');
  });

  it('rejects an out-of-range drop without mutating slots', () => {
    const bag = Inventory.starter();
    const before = bag.getSlots();
    const result = bag.moveSlot(0, 99);
    expect(result.ok).toBe(false);
    expect(bag.getSlots()).toEqual(before);
  });

  it('selects hotbar slots and keeps stack counts after a merge', () => {
    const bag = Inventory.starter();
    expect(bag.selectHotbar(1)).toBe(true);
    expect(bag.getSelectedHotbarIndex()).toBe(1);
    expect(bag.selectHotbar(9)).toBe(false);

    bag.place(10, 'clay', 3);
    bag.place(11, 'clay', 2);
    const merged = bag.moveSlot(11, 10);
    expect(merged.ok).toBe(true);
    expect(bag.getSlot(10)?.quantity).toBe(5);
    expect(bag.getSlot(11)).toBeNull();
  });
});
