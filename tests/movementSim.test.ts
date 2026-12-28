import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  stepMovement,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from '../src/systems/movementSim';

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
    expect(afterOne.vx).toBeGreaterThan(0);
    expect(afterOne.vx).toBeLessThan(cfg.walkSpeed);

    const later = run(afterOne, 40, input({ moveX: 1 }), contacts());
    expect(Math.abs(later.vx - cfg.walkSpeed)).toBeLessThan(1);
  });

  it('applies ground friction so the player does not stop instantly', () => {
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
  });

  it('preserves air momentum while allowing reduced air control', () => {
    let state = run(createMovementState(), 40, input({ moveX: 1 }), contacts());
    const launched = state.vx;
    state = stepMovement(state, contacts({ grounded: false, y: 460 }), input({ moveX: 1 }), 16, cfg).state;
    const held = run(state, 8, input({ moveX: 1 }), contacts({ grounded: false, y: 450 }));
    expect(held.vx).toBeGreaterThanOrEqual(launched - 1);

    const steered = run(held, 6, input({ moveX: -1 }), contacts({ grounded: false, y: 440 }));
    expect(steered.vx).toBeLessThan(held.vx);
    expect(steered.vx).toBeGreaterThan(-cfg.airSpeed);
  });

  it('jumps from the ground and cuts height when jump is released', () => {
    const jumped = stepMovement(
      createMovementState(),
      contacts(),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    expect(jumped.vy).toBe(cfg.jumpVelocity);
    expect(jumped.jumping).toBe(true);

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
    expect(cut.vy).toBeGreaterThan(held.vy);
    expect(cut.vy).toBeLessThan(0);
  });

  it('allows a coyote jump shortly after leaving the ground', () => {
    let state = stepMovement(createMovementState(), contacts(), input(), 16, cfg).state;
    state = run(state, 4, input(), contacts({ grounded: false, y: 486 }));
    expect(state.coyoteMs).toBeGreaterThan(0);

    const jumped = stepMovement(
      state,
      contacts({ grounded: false, y: 488 }),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    expect(jumped.vy).toBe(cfg.jumpVelocity);
  });

  it('rejects a jump after coyote time expires', () => {
    let state = stepMovement(createMovementState(), contacts(), input(), 16, cfg).state;
    state = run(state, 12, input(), contacts({ grounded: false, y: 500 }));
    expect(state.coyoteMs).toBe(0);

    const missed = stepMovement(
      state,
      contacts({ grounded: false, y: 520 }),
      input({ jump: true, jumpPressed: true }),
      16,
      cfg,
    ).state;
    expect(missed.vy).toBeGreaterThan(cfg.jumpVelocity);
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
    expect(state.jumpBufferMs).toBeGreaterThan(0);

    const landedJump = stepMovement(state, contacts({ y: 480 }), input({ jump: true }), 16, cfg).state;
    expect(landedJump.vy).toBe(cfg.jumpVelocity);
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
    expect(state.vy).toBe(0);
    expect(state.jumping).toBe(false);
  });

  it('climbs ladders with vertical control and no fall acceleration', () => {
    const climbed = stepMovement(
      createMovementState(),
      contacts({ grounded: false, onLadder: true, y: 400 }),
      input({ up: true }),
      16,
      cfg,
    ).state;
    expect(climbed.mode).toBe('climb');
    expect(climbed.vy).toBe(-cfg.climbSpeed);

    const held = stepMovement(
      climbed,
      contacts({ grounded: false, onLadder: true, y: 390 }),
      input(),
      16,
      cfg,
    ).state;
    expect(held.mode).toBe('climb');
    expect(held.vy).toBe(0);
  });

  it('wall-climbs when pressing into a wall and slides when falling against it', () => {
    const climb = stepMovement(
      createMovementState(),
      contacts({ grounded: false, wallRight: true, y: 400 }),
      input({ moveX: 1, up: true }),
      16,
      cfg,
    ).state;
    expect(climb.mode).toBe('climb');
    expect(climb.vy).toBe(-cfg.climbSpeed);

    const falling = createMovementState();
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
    expect(slide.mode).toBe('air');
    expect(slide.vy).toBeLessThanOrEqual(cfg.wallSlideSpeed);
  });

  it('mantles a ledge when a grab is available', () => {
    const mantle = stepMovement(
      createMovementState(),
      contacts({ grounded: false, wallRight: true, ledgeRight: true, y: 360 }),
      input({ moveX: 1, up: true }),
      16,
      cfg,
    ).state;
    expect(mantle.mode).toBe('ledge');
    expect(mantle.vx).toBeGreaterThan(0);
    expect(mantle.vy).toBeLessThan(0);
  });

  it('climbs downward on a ladder even when standing on a platform', () => {
    const held = stepMovement(
      createMovementState(),
      contacts({ grounded: true, onLadder: true, y: 266 }),
      input({ down: true }),
      16,
      cfg,
    ).state;
    expect(held.mode).toBe('climb');
    expect(held.vy).toBe(cfg.climbSpeed);
  });

  it('dismounts upward when climbing off the top of a ladder', () => {
    const state = createMovementState();
    state.mode = 'climb';
    state.vy = -cfg.climbSpeed;
    const dismount = stepMovement(
      state,
      contacts({ grounded: false, onLadder: false, dismountUp: true, y: 300 }),
      input({ up: true }),
      16,
      cfg,
    ).state;
    expect(dismount.mode).toBe('air');
    expect(dismount.vy).toBeLessThan(0);
    expect(dismount.vx).toBe(0);
  });

  it('tracks fall distance and reports a landing hook without applying damage', () => {
    let state = createMovementState();
    state.wasGrounded = true;
    state = stepMovement(state, contacts({ grounded: false, y: 200 }), input(), 16, cfg).state;
    state = run(state, 20, input(), contacts({ grounded: false, y: 360 }));
    expect(state.fallDistance).toBeGreaterThan(0);
    expect(state.peakFallSpeed).toBeGreaterThan(0);

    const result = stepMovement(state, contacts({ y: 480 }), input(), 16, cfg);
    expect(result.landed).toBeTruthy();
    expect(result.landed?.suggestedDamage).toBe(0);
    expect(result.landed?.fallDistance ?? 0).toBeGreaterThan(0);
    expect(result.state.mode).toBe('ground');
  });
});
