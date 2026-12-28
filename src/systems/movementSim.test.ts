import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_MOVEMENT_CONFIG,
  MAX_DELTA_MS,
  clampDeltaMs,
  createMovePose,
  createMovementContacts,
  createMovementInput,
  createMovementState,
  createMovementStepResult,
  normalizeMove,
  resolveFreeRoamMove,
  stepMovement,
  writeMovementContacts,
  writeMovementInput,
  type MovementContacts,
  type MovementInput,
  type MovementState,
  type SolidSampler,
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

function rectSampler(x0: number, y0: number, x1: number, y1: number): SolidSampler {
  return {
    isSolidAt(x: number, y: number) {
      return x >= x0 && x < x1 && y >= y0 && y < y1;
    },
  };
}

describe('movementSim collision and buffers', () => {
  it('slides along a wall by zeroing only the collided axis', () => {
    const pose = createMovePose(112, 80);
    pose.vx = 180;
    pose.vy = 90;
    resolveFreeRoamMove(pose, 0.05, cfg.radius, rectSampler(120, 0, 160, 240), {
      left: 0,
      top: 0,
      right: 400,
      bottom: 400,
    });
    assert.ok(pose.x < 120 - cfg.radius + 1);
    assert.ok(pose.y > 80);
    assert.equal(pose.vx, 0);
    assert.equal(pose.vy, 90);
  });

  it('nudges around a grazed tile corner instead of snagging dead', () => {
    const pose = createMovePose(110, 112);
    pose.vx = 160;
    pose.vy = 0;
    resolveFreeRoamMove(pose, 0.05, cfg.radius, rectSampler(120, 120, 160, 160), {
      left: 0,
      top: 0,
      right: 400,
      bottom: 400,
    });
    assert.ok(pose.x > 110);
    assert.ok(pose.y < 112);
    assert.equal(pose.vx, 160);
  });

  it('clamps large delta and does not tunnel through a thin wall', () => {
    assert.equal(clampDeltaMs(400), MAX_DELTA_MS);
    assert.equal(clampDeltaMs(-12), 0);

    const pose = createMovePose(80, 60);
    pose.vx = cfg.sprintSpeed;
    pose.vy = 0;
    resolveFreeRoamMove(pose, 0.4, cfg.radius, rectSampler(100, 0, 108, 200), {
      left: 0,
      top: 0,
      right: 400,
      bottom: 400,
    });
    assert.ok(pose.x < 100);
    assert.ok(pose.x > 80);
    assert.equal(pose.vx, 0);
  });

  it('reuses step, input, and contact buffers without replacing object identity', () => {
    const inputBuf = createMovementInput();
    const contactBuf = createMovementContacts();
    const out = createMovementStepResult();
    writeMovementInput(inputBuf, 1, 0, false, false);
    writeMovementContacts(contactBuf, false, false, false, false, false, false, 40, 40);

    const first = stepMovement(createMovementState(), contactBuf, inputBuf, 16, cfg, out);
    assert.equal(first, out);
    assert.equal(first.state, out.state);
    const vx = out.state.vx;
    const second = stepMovement(out.state, contactBuf, inputBuf, 16, cfg, out);
    assert.equal(second, out);
    assert.equal(second.state, out.state);
    assert.ok(second.state.vx > vx);
  });
});
