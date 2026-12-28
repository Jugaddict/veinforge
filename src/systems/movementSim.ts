/**
 * Pure, Phaser-free movement simulation for Veinforge.
 * Arcade Physics owns collision; this module owns velocity, timers, and state.
 *
 * DESIGN.md: grounded with momentum, climbing, responsive physics.
 * Fall damage is deferred — landings are reported through hooks only.
 */

export type MoveMode = 'ground' | 'air' | 'climb' | 'ledge';

export interface MovementConfig {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  groundAccel: number;
  groundFriction: number;
  turnAccel: number;
  airAccel: number;
  airFriction: number;
  airSpeed: number;
  gravity: number;
  maxFallSpeed: number;
  jumpVelocity: number;
  jumpCutMultiplier: number;
  coyoteMs: number;
  jumpBufferMs: number;
  climbSpeed: number;
  climbStrafeSpeed: number;
  wallSlideSpeed: number;
  ledgeDurationMs: number;
  ledgeUpSpeed: number;
  ledgeForwardSpeed: number;
  hardLandDistance: number;
  hardLandDamp: number;
  standHeight: number;
  crouchHeight: number;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  walkSpeed: 168,
  sprintSpeed: 268,
  crouchSpeed: 78,
  groundAccel: 720,
  groundFriction: 980,
  turnAccel: 1680,
  airAccel: 620,
  airFriction: 70,
  airSpeed: 168,
  gravity: 980,
  maxFallSpeed: 720,
  jumpVelocity: -392,
  jumpCutMultiplier: 0.42,
  coyoteMs: 110,
  jumpBufferMs: 130,
  climbSpeed: 132,
  climbStrafeSpeed: 70,
  wallSlideSpeed: 92,
  ledgeDurationMs: 140,
  ledgeUpSpeed: -210,
  ledgeForwardSpeed: 150,
  hardLandDistance: 220,
  hardLandDamp: 0.55,
  standHeight: 36,
  crouchHeight: 22,
};

export interface MovementInput {
  moveX: -1 | 0 | 1;
  up: boolean;
  down: boolean;
  jump: boolean;
  jumpPressed: boolean;
  jumpReleased: boolean;
  sprint: boolean;
  crouch: boolean;
}

export interface MovementContacts {
  grounded: boolean;
  ceiling: boolean;
  wallLeft: boolean;
  wallRight: boolean;
  onLadder: boolean;
  ledgeLeft: boolean;
  ledgeRight: boolean;
  dismountUp: boolean;
  y: number;
}

export interface LandingInfo {
  fallDistance: number;
  impactSpeed: number;
  hardLanding: boolean;
  /** Always 0 while DESIGN.md defers fall damage. Consumers may replace this later. */
  suggestedDamage: number;
}

export interface MovementState {
  vx: number;
  vy: number;
  mode: MoveMode;
  facing: 1 | -1;
  coyoteMs: number;
  jumpBufferMs: number;
  jumping: boolean;
  crouching: boolean;
  sprinting: boolean;
  wasGrounded: boolean;
  fallStartY: number | null;
  fallDistance: number;
  peakFallSpeed: number;
  lastLanding: LandingInfo | null;
  ledgeMs: number;
  ledgeDir: 1 | -1;
  climbDetachMs: number;
}

export interface MovementStepResult {
  state: MovementState;
  vx: number;
  vy: number;
  crouching: boolean;
  landed: LandingInfo | null;
}

export function createMovementState(): MovementState {
  return {
    vx: 0,
    vy: 0,
    mode: 'air',
    facing: 1,
    coyoteMs: 0,
    jumpBufferMs: 0,
    jumping: false,
    crouching: false,
    sprinting: false,
    wasGrounded: false,
    fallStartY: null,
    fallDistance: 0,
    peakFallSpeed: 0,
    lastLanding: null,
    ledgeMs: 0,
    ledgeDir: 1,
    climbDetachMs: 0,
  };
}

export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function targetGroundSpeed(input: MovementInput, crouching: boolean, config: MovementConfig): number {
  if (crouching) return config.crouchSpeed;
  if (input.sprint) return config.sprintSpeed;
  return config.walkSpeed;
}

function applyHorizontal(
  vx: number,
  input: MovementInput,
  grounded: boolean,
  crouching: boolean,
  dt: number,
  config: MovementConfig,
): number {
  if (grounded) {
    if (input.moveX !== 0) {
      const target = input.moveX * targetGroundSpeed(input, crouching, config);
      const reversing = vx !== 0 && Math.sign(vx) !== input.moveX;
      const accel = reversing ? config.turnAccel : config.groundAccel;
      return approach(vx, target, accel * dt);
    }
    return approach(vx, 0, config.groundFriction * dt);
  }

  if (input.moveX !== 0) {
    const next = vx + input.moveX * config.airAccel * dt;
    const cap = Math.max(config.airSpeed, Math.abs(vx));
    return clamp(next, -cap, cap);
  }
  return approach(vx, 0, config.airFriction * dt);
}

function wantsClimb(input: MovementInput, contacts: MovementContacts, state: MovementState): boolean {
  if (state.climbDetachMs > 0) return false;
  if (contacts.grounded && contacts.onLadder && !input.up && !input.down && input.moveX === 0) {
    return false;
  }
  if (contacts.onLadder && (input.up || input.down || input.moveX !== 0 || state.mode === 'climb')) {
    return true;
  }
  const pressingIntoWall =
    (contacts.wallLeft && input.moveX < 0) || (contacts.wallRight && input.moveX > 0);
  if (pressingIntoWall && (input.up || input.jump)) {
    return true;
  }
  if (state.mode === 'climb' && (contacts.onLadder || contacts.wallLeft || contacts.wallRight)) {
    if (contacts.grounded && !input.up && !input.down && input.moveX === 0) return false;
    return input.up || input.down || input.moveX !== 0 || contacts.onLadder;
  }
  return false;
}

function beginFall(state: MovementState, y: number): void {
  if (state.fallStartY === null) {
    state.fallStartY = y;
    state.fallDistance = 0;
    state.peakFallSpeed = 0;
  }
}

function trackFall(state: MovementState, y: number, vy: number): void {
  if (state.fallStartY === null) return;
  state.fallDistance = Math.max(state.fallDistance, y - state.fallStartY);
  if (vy > 0) state.peakFallSpeed = Math.max(state.peakFallSpeed, vy);
}

function makeLanding(state: MovementState, config: MovementConfig): LandingInfo {
  const fallDistance = state.fallDistance;
  const impactSpeed = state.peakFallSpeed;
  return {
    fallDistance,
    impactSpeed,
    hardLanding: fallDistance >= config.hardLandDistance || impactSpeed >= config.maxFallSpeed * 0.85,
    suggestedDamage: 0,
  };
}

export function stepMovement(
  prev: MovementState,
  contacts: MovementContacts,
  input: MovementInput,
  dtMs: number,
  config: MovementConfig = DEFAULT_MOVEMENT_CONFIG,
): MovementStepResult {
  const dt = Math.max(0, dtMs) / 1000;
  const state: MovementState = { ...prev, lastLanding: prev.lastLanding };
  let vx = prev.vx;
  let vy = prev.vy;
  let landed: LandingInfo | null = null;

  if (input.moveX !== 0) state.facing = input.moveX;

  if (input.jumpPressed) state.jumpBufferMs = config.jumpBufferMs;
  else state.jumpBufferMs = Math.max(0, state.jumpBufferMs - dtMs);

  const grounded = contacts.grounded && vy >= -20;
  if (grounded) state.coyoteMs = config.coyoteMs;
  else state.coyoteMs = Math.max(0, state.coyoteMs - dtMs);

  state.climbDetachMs = Math.max(0, state.climbDetachMs - dtMs);
  state.ledgeMs = Math.max(0, state.ledgeMs - dtMs);

  const canStand = !contacts.ceiling;
  if (input.crouch) state.crouching = true;
  else if (canStand) state.crouching = false;

  state.sprinting = Boolean(input.sprint && !state.crouching && grounded && input.moveX !== 0);

  if (state.mode === 'ledge' && state.ledgeMs > 0 && !grounded) {
    vx = state.ledgeDir * config.ledgeForwardSpeed;
    vy = config.ledgeUpSpeed;
    state.vx = vx;
    state.vy = vy;
    state.wasGrounded = false;
    beginFall(state, contacts.y);
    trackFall(state, contacts.y, vy);
    return { state, vx, vy, crouching: state.crouching, landed: null };
  }
  if (state.mode === 'ledge' && (grounded || state.ledgeMs <= 0)) {
    state.mode = grounded ? 'ground' : 'air';
  }

  const ledgeAvailable = contacts.ledgeLeft || contacts.ledgeRight;
  if (
    ledgeAvailable &&
    !grounded &&
    (input.up || input.jumpPressed || state.mode === 'climb') &&
    (contacts.wallLeft || contacts.wallRight || state.mode === 'climb')
  ) {
    state.mode = 'ledge';
    state.ledgeDir = contacts.ledgeRight || contacts.wallRight ? 1 : -1;
    if (contacts.ledgeLeft && !contacts.ledgeRight) state.ledgeDir = -1;
    state.ledgeMs = config.ledgeDurationMs;
    state.jumping = false;
    vx = state.ledgeDir * config.ledgeForwardSpeed;
    vy = config.ledgeUpSpeed;
    state.vx = vx;
    state.vy = vy;
    return { state, vx, vy, crouching: state.crouching, landed: null };
  }

  if (contacts.dismountUp && !contacts.grounded) {
    state.mode = 'air';
    state.jumping = false;
    vx = input.moveX * config.climbStrafeSpeed;
    vy = -Math.max(80, config.climbSpeed * 0.7);
    state.vx = vx;
    state.vy = vy;
    return { state, vx, vy, crouching: state.crouching, landed: null };
  }

  const climbing = wantsClimb(input, contacts, state);
  if (climbing) {
    state.mode = 'climb';
    state.jumping = false;
    const climbX = contacts.onLadder ? input.moveX * config.climbStrafeSpeed : input.moveX * 24;
    vx = climbX;
    if (input.up) vy = -config.climbSpeed;
    else if (input.down) vy = config.climbSpeed;
    else vy = 0;

    if (input.jumpPressed) {
      state.mode = 'air';
      state.climbDetachMs = 160;
      state.jumpBufferMs = 0;
      const away = contacts.wallLeft ? 1 : contacts.wallRight ? -1 : state.facing;
      vx = away * config.walkSpeed * 0.85;
      vy = config.jumpVelocity * 0.82;
      state.jumping = true;
    }

    state.vx = vx;
    state.vy = vy;
    state.wasGrounded = grounded;
    if (!grounded) {
      beginFall(state, contacts.y);
      trackFall(state, contacts.y, vy);
    }
    return { state, vx, vy, crouching: state.crouching, landed: null };
  }

  if (state.mode === 'climb') state.mode = grounded ? 'ground' : 'air';

  const canCoyoteJump = grounded || state.coyoteMs > 0;
  if (state.jumpBufferMs > 0 && canCoyoteJump && !contacts.ceiling) {
    vy = config.jumpVelocity;
    state.jumping = true;
    state.coyoteMs = 0;
    state.jumpBufferMs = 0;
    state.mode = 'air';
    vx = applyHorizontal(vx, input, false, state.crouching, dt, config);
    state.vx = vx;
    state.vy = vy;
    state.wasGrounded = false;
    beginFall(state, contacts.y);
    return { state, vx, vy, crouching: state.crouching, landed: null };
  }

  if (state.jumping && input.jumpReleased && vy < 0) {
    vy *= config.jumpCutMultiplier;
    state.jumping = false;
  }
  if (vy >= 0) state.jumping = false;

  vx = applyHorizontal(vx, input, grounded, state.crouching, dt, config);

  if (grounded) {
    if (!state.wasGrounded && (state.fallDistance > 8 || state.peakFallSpeed > 80)) {
      landed = makeLanding(state, config);
      state.lastLanding = landed;
      if (landed.hardLanding) vx *= config.hardLandDamp;
    }
    state.fallStartY = null;
    state.fallDistance = 0;
    state.peakFallSpeed = 0;
    if (vy > 0) vy = 0;
    state.mode = 'ground';
  } else {
    state.mode = 'air';
    beginFall(state, contacts.y);
    vy += config.gravity * dt;
    if (vy > config.maxFallSpeed) vy = config.maxFallSpeed;
    if (contacts.ceiling && vy < 0) {
      vy = 0;
      state.jumping = false;
    }
    const sliding =
      ((contacts.wallLeft && input.moveX < 0) || (contacts.wallRight && input.moveX > 0)) && vy > 0;
    if (sliding) vy = Math.min(vy, config.wallSlideSpeed);
    trackFall(state, contacts.y, vy);
  }

  state.vx = vx;
  state.vy = vy;
  state.wasGrounded = grounded;
  return { state, vx, vy, crouching: state.crouching, landed };
}
