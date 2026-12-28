import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  normalizeMove,
  stepMovement,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from './movementSim.ts';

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
    assert.ok(afterOne.vx > 0);
    assert.ok(afterOne.vx < cfg.walkSpeed);

    const later = run(afterOne, 40, input({ moveX: 1 }), contacts());
    assert.ok(Math.abs(later.vx - cfg.walkSpeed) < 1);
    assert.equal(later.vy, 0);
  });

  it('moves freely on the Y axis without gravity pulling downward', () => {
    const north = run(createMovementState(), 40, input({ moveY: -1 }), contacts());
    assert.ok(north.vy < 0);
    assert.ok(Math.abs(north.vy + cfg.walkSpeed) < 1);
    assert.equal(north.facing, 'n');

    const idle = run(north, 40, input(), contacts());
    assert.equal(idle.vy, 0);
    assert.equal(idle.vx, 0);
  });

  it('normalizes diagonal input so diagonals are not faster', () => {
    const diagonal = normalizeMove(1, 1);
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-5);

    const cardinal = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const diag = run(createMovementState(), 50, input({ moveX: 1, moveY: 1 }), contacts());
    assert.ok(Math.hypot(diag.vx, diag.vy) < Math.hypot(cardinal.vx, cardinal.vy) + 1);
    assert.ok(Math.hypot(diag.vx, diag.vy) > cfg.walkSpeed - 2);
  });

  it('applies friction so the player does not stop instantly', () => {
    let state = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const coast = stepMovement(state, contacts(), input(), 16, cfg).state;
    assert.ok(coast.vx > 0);
    assert.ok(coast.vx < state.vx);

    state = run(coast, 40, input(), contacts());
    assert.equal(state.vx, 0);
  });

  it('turns around faster than accelerating from rest', () => {
    const movingRight = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const turned = stepMovement(movingRight, contacts(), input({ moveX: -1 }), 16, cfg).state;
    const fromRest = stepMovement(createMovementState(), contacts(), input({ moveX: -1 }), 16, cfg).state;
    assert.ok(Math.abs(turned.vx - movingRight.vx) > Math.abs(fromRest.vx));
  });

  it('sprints faster than walking and crouch is slower', () => {
    const walk = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const sprint = run(createMovementState(), 50, input({ moveX: 1, sprint: true }), contacts());
    const crouch = run(createMovementState(), 50, input({ moveX: 1, crouch: true }), contacts());
    assert.ok(sprint.vx > walk.vx);
    assert.ok(crouch.vx < walk.vx);
    assert.ok(Math.abs(sprint.vx - cfg.sprintSpeed) < 1);
    assert.equal(crouch.mode, 'crouch');
  });

  it('slows movement in water and on rough terrain', () => {
    const walk = run(createMovementState(), 50, input({ moveX: 1 }), contacts());
    const wade = run(createMovementState(), 50, input({ moveX: 1, sprint: true }), contacts({ inWater: true }));
    const rough = run(createMovementState(), 50, input({ moveX: 1 }), contacts({ roughTerrain: true }));
    assert.ok(wade.vx < walk.vx);
    assert.equal(wade.sprinting, false);
    assert.equal(wade.mode, 'wade');
    assert.ok(rough.vx < walk.vx);
  });

  it('stops velocity into blocked axes while allowing a slide along the free axis', () => {
    const blocked = stepMovement(
      createMovementState(),
      contacts({ blockedRight: true }),
      input({ moveX: 1, moveY: 1 }),
      16,
      cfg,
    ).state;
    assert.equal(blocked.vx, 0);
    assert.ok(blocked.vy > 0);
  });
});
