import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  stepMovement,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from './movementSim.ts';

const cfg = DEFAULT_MOVEMENT_CONFIG;

function input(partial: Partial<MovementInput> = {}): MovementInput {
  return {
    moveX: 0,
    up: false,
    down: false,
    jump: false,
    jumpPressed: false,
    jumpReleased: false,
    sprint: false,
    crouch: false,
    ...partial,
  };
}

function contacts(partial: Partial<MovementContacts> = {}): MovementContacts {
  return {
    grounded: true,
    ceiling: false,
    wallLeft: false,
    wallRight: false,
    onLadder: false,
    ledgeLeft: false,
    ledgeRight: false,
    dismountUp: false,
    y: 480,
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

describe('movementSim', () => {
  it('accelerates with weight instead of snapping to walk speed', () => {
    const start = createMovementState();
    const afterOne = stepMovement(start, contacts(), input({ moveX: 1 }), 16, cfg).state;
    assert.ok(afterOne.vx > 0);
    assert.ok(afterOne.vx < cfg.walkSpeed);

    const later = run(afterOne, 40, input({ moveX: 1 }), contacts());
    assert.ok(Math.abs(later.vx - cfg.walkSpeed) < 1);
  });

  it('applies ground friction so the player does not stop instantly', () => {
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
  });

  it('preserves air momentum while allowing reduced air control', () => {
    let state = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const launched = state.vx;
    state = stepMovement(state, contacts({ grounded: false, y: 460 }), input({ moveX: 1 }), 16, cfg).state;
    const held = run(state, 8, input({ moveX: 1 }), contacts({ grounded: false, y: 450 }));
    assert.ok(held.vx >= launched - 1);

    const steered = run(held, 6, input({ moveX: -1 }), contacts({ grounded: false, y: 440 }));
    assert.ok(steered.vx < held.vx);
    assert.ok(steered.vx > -cfg.airSpeed);
  });

  it('jumps from the ground and cuts height when jump is released', () => {
    const jumped = stepMovement(
      createMovementState(),
      contacts(),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    assert.equal(jumped.vy, cfg.jumpVelocity);
    assert.equal(jumped.jumping, true);

    const held = stepMovement(
      jumped,
      contacts({ grounded: false, y: 460 }),
      input({ jump: true }),
      16,
      cfg,
    ).state;
    const cut = stepMovement(
      jumped,
      contacts({ grounded: false, y: 460 }),
      input({ jumpReleased: true }),
      16,
      cfg,
    ).state;
    assert.ok(cut.vy > held.vy);
    assert.ok(cut.vy < 0);
  });

  it('allows a coyote jump shortly after leaving the ground', () => {
    let state = stepMovement(createMovementState(), contacts(), input(), 16, cfg).state;
    state = run(state, 4, input(), contacts({ grounded: false, y: 486 }));
    assert.ok(state.coyoteMs > 0);

    const jumped = stepMovement(
      state,
      contacts({ grounded: false, y: 488 }),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    assert.equal(jumped.vy, cfg.jumpVelocity);
  });

  it('rejects a jump after coyote time expires', () => {
    let state = stepMovement(createMovementState(), contacts(), input(), 16, cfg).state;
    state = run(state, 12, input(), contacts({ grounded: false, y: 500 }));
    assert.equal(state.coyoteMs, 0);

    const missed = stepMovement(
      state,
      contacts({ grounded: false, y: 520 }),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    assert.ok(missed.vy > cfg.jumpVelocity);
  });

  it('buffers a jump pressed just before landing', () => {
    let state = createMovementState();
    state.wasGrounded = false;
    state.mode = 'air';
    state.vy = 200;
    state = stepMovement(
      state,
      contacts({ grounded: false, y: 470 }),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    assert.ok(state.jumpBufferMs > 0);

    const landedJump = stepMovement(state, contacts({ y: 480 }), input({ jump: true }), 16, cfg).state;
    assert.equal(landedJump.vy, cfg.jumpVelocity);
  });

  it('zeros upward velocity when hitting a ceiling', () => {
    let state = createMovementState();
    state.vy = cfg.jumpVelocity;
    state.jumping = true;
    state.mode = 'air';
    state = stepMovement(
      state,
      contacts({ grounded: false, ceiling: true, y: 300 }),
      input({ jump: true }),
      16,
      cfg,
    ).state;
    assert.equal(state.vy, 0);
    assert.equal(state.jumping, false);
  });

  it('climbs ladders with vertical control and no fall acceleration', () => {
    const climbed = stepMovement(
      createMovementState(),
      contacts({ grounded: false, onLadder: true, y: 400 }),
      input({ up: true }),
      16,
      cfg,
    ).state;
    assert.equal(climbed.mode, 'climb');
    assert.equal(climbed.vy, -cfg.climbSpeed);

    const held = stepMovement(
      climbed,
      contacts({ grounded: false, onLadder: true, y: 390 }),
      input(),
      16,
      cfg,
    ).state;
    assert.equal(held.mode, 'climb');
    assert.equal(held.vy, 0);
  });

  it('wall-climbs when pressing into a wall and slides when falling against it', () => {
    const climb = stepMovement(
      createMovementState(),
      contacts({ grounded: false, wallRight: true, y: 400 }),
      input({ moveX: 1, up: true }),
      16,
      cfg,
    ).state;
    assert.equal(climb.mode, 'climb');
    assert.equal(climb.vy, -cfg.climbSpeed);

    let falling = createMovementState();
    falling.vy = 300;
    falling.mode = 'air';
    falling.wasGrounded = false;
    const slide = stepMovement(
      falling,
      contacts({ grounded: false, wallRight: true, y: 420 }),
      input({ moveX: 1 }),
      16,
      cfg,
    ).state;
    assert.equal(slide.mode, 'air');
    assert.ok(slide.vy <= cfg.wallSlideSpeed);
  });

  it('mantles a ledge when a grab is available', () => {
    const mantle = stepMovement(
      createMovementState(),
      contacts({ grounded: false, wallRight: true, ledgeRight: true, y: 360 }),
      input({ moveX: 1, up: true }),
      16,
      cfg,
    ).state;
    assert.equal(mantle.mode, 'ledge');
    assert.ok(mantle.vx > 0);
    assert.ok(mantle.vy < 0);
  });

  it('climbs downward on a ladder even when standing on a platform', () => {
    const held = stepMovement(
      createMovementState(),
      contacts({ grounded: true, onLadder: true, y: 266 }),
      input({ down: true }),
      16,
      cfg,
    ).state;
    assert.equal(held.mode, 'climb');
    assert.equal(held.vy, cfg.climbSpeed);
  });

  it('dismounts upward when climbing off the top of a ladder', () => {
    let state = createMovementState();
    state.mode = 'climb';
    state.vy = -cfg.climbSpeed;
    const dismount = stepMovement(
      state,
      contacts({ grounded: false, onLadder: false, dismountUp: true, y: 300 }),
      input({ up: true }),
      16,
      cfg,
    ).state;
    assert.equal(dismount.mode, 'air');
    assert.ok(dismount.vy < 0);
    assert.equal(dismount.vx, 0);
  });

  it('tracks fall distance and reports a landing hook without applying damage', () => {
    let state = createMovementState();
    state.wasGrounded = true;
    state = stepMovement(state, contacts({ grounded: false, y: 200 }), input(), 16, cfg).state;
    state = run(state, 20, input(), contacts({ grounded: false, y: 360 }));
    assert.ok(state.fallDistance > 0);
    assert.ok(state.peakFallSpeed > 0);

    const result = stepMovement(state, contacts({ y: 480 }), input(), 16, cfg);
    assert.ok(result.landed);
    assert.equal(result.landed?.suggestedDamage, 0);
    assert.ok((result.landed?.fallDistance ?? 0) > 0);
    assert.equal(result.state.mode, 'ground');
  });
});
