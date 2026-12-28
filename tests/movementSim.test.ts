import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  normalizeMove,
  stepMovement,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from '../src/systems/movementSim';

const cfg = DEFAULT_MOVEMENT_CONFIG;

function input(partial: Partial<MovementInput> = {}): MovementInput {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    crouch: false,
    ...partial,
  };
}

function contacts(partial: Partial<MovementContacts> = {}): MovementContacts {
  return {
    blockedLeft: false,
    blockedRight: false,
    blockedUp: false,
    blockedDown: false,
    inWater: false,
    roughTerrain: false,
    x: 400,
    y: 300,
    ...partial,
  };
}

function run(
  state: MovementState,
  frames: number,
  inp: MovementInput,
  con: MovementContacts,
  dt = 16,
): MovementState {
  let next = state;
  for (let i = 0; i < frames; i++) {
    next = stepMovement(next, con, inp, dt, cfg).state;
  }
  return next;
}

describe('movementSim free-roam', () => {
  it('accelerates with weight instead of snapping to walk speed', () => {
    const start = createMovementState();
    const afterOne = stepMovement(start, contacts(), input({ moveX: 1 }), 16, cfg).state;
    expect(afterOne.vx).toBeGreaterThan(0);
    expect(afterOne.vx).toBeLessThan(cfg.walkSpeed);

    const later = run(afterOne, 40, input({ moveX: 1 }), contacts());
    expect(Math.abs(later.vx - cfg.walkSpeed)).toBeLessThan(1);
    expect(later.vy).toBe(0);
  });

  it('moves freely on the Y axis without gravity pulling downward', () => {
    const north = run(createMovementState(), 40, input({ moveY: -1 }), contacts());
    expect(north.vy).toBeLessThan(0);
    expect(Math.abs(north.vy + cfg.walkSpeed)).toBeLessThan(1);
    expect(north.facing).toBe('n');

    const idle = run(north, 40, input(), contacts());
    expect(idle.vy).toBe(0);
    expect(idle.vx).toBe(0);
  });

  it('normalizes diagonal input so diagonals are not faster', () => {
    const diagonal = normalizeMove(1, 1);
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1, 5);

    const cardinal = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const diag = run(createMovementState(), 50, input({ moveX: 1, moveY: 1 }), contacts());
    expect(Math.hypot(diag.vx, diag.vy)).toBeLessThan(Math.hypot(cardinal.vx, cardinal.vy) + 1);
    expect(Math.hypot(diag.vx, diag.vy)).toBeGreaterThan(cfg.walkSpeed - 2);
  });

  it('applies friction so the player does not stop instantly', () => {
    let state = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const coast = stepMovement(state, contacts(), input(), 16, cfg).state;
    expect(coast.vx).toBeGreaterThan(0);
    expect(coast.vx).toBeLessThan(state.vx);

    state = run(coast, 40, input(), contacts());
    expect(state.vx).toBe(0);
  });

  it('turns around faster than accelerating from rest', () => {
    const movingRight = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const turned = stepMovement(movingRight, contacts(), input({ moveX: -1 }), 16, cfg).state;
    const fromRest = stepMovement(createMovementState(), contacts(), input({ moveX: -1 }), 16, cfg).state;
    expect(Math.abs(turned.vx - movingRight.vx)).toBeGreaterThan(Math.abs(fromRest.vx));
  });

  it('sprints faster than walking and crouch is slower', () => {
    const walk = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const sprint = run(createMovementState(), 50, input({ moveX: 1, sprint: true }), contacts());
    const crouch = run(createMovementState(), 50, input({ moveX: 1, crouch: true }), contacts());
    expect(sprint.vx).toBeGreaterThan(walk.vx);
    expect(crouch.vx).toBeLessThan(walk.vx);
    expect(Math.abs(sprint.vx - cfg.sprintSpeed)).toBeLessThan(1);
    expect(crouch.mode).toBe('crouch');
  });

  it('slows movement in water and on rough terrain', () => {
    const walk = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const wade = run(createMovementState(), 50, input({ moveX: 1, sprint: true }), contacts({ inWater: true }));
    const rough = run(createMovementState(), 50, input({ moveX: 1 }), contacts({ roughTerrain: true }));
    expect(wade.vx).toBeLessThan(walk.vx);
    expect(wade.sprinting).toBe(false);
    expect(wade.mode).toBe('wade');
    expect(rough.vx).toBeLessThan(walk.vx);
  });

  it('stops velocity into blocked axes while allowing a slide along the free axis', () => {
    const blocked = stepMovement(
      createMovementState(),
      contacts({ blockedRight: true }),
      input({ moveX: 1, moveY: 1 }),
      16,
      cfg,
    ).state;
    expect(blocked.vx).toBe(0);
    expect(blocked.vy).toBeGreaterThan(0);
  });
});
