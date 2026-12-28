/**
 * Pure, Phaser-free free-roam movement simulation for Veinforge.
 * Arcade Physics may own the body; this module owns X/Y velocity, facing, and drag.
 *
 * PERSPECTIVE.md: free-roam X/Y plane, no platformer gravity.
 * DESIGN.md: Rust-like momentum, acceleration, and responsive controls.
 */

export type MoveMode = 'idle' | 'walk' | 'sprint' | 'crouch' | 'wade';
export type Facing = 'n' | 's' | 'e' | 'w';

export const WATER_TILE_ID = 4;
export const SAND_TILE_ID = 3;
export const CLAY_TILE_ID = 7;
export const CAVE_TILE_ID = 12;

export interface MovementConfig {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  wadeSpeed: number;
  roughSpeed: number;
  accel: number;
  friction: number;
  turnAccel: number;
  waterDrag: number;
  roughDrag: number;
  radius: number;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  walkSpeed: 168,
  sprintSpeed: 268,
  crouchSpeed: 78,
  wadeSpeed: 96,
  roughSpeed: 124,
  accel: 780,
  friction: 980,
  turnAccel: 1680,
  waterDrag: 420,
  roughDrag: 240,
  radius: 9,
};

export interface MovementInput {
  moveX: number;
  moveY: number;
  sprint: boolean;
  crouch: boolean;
}

export interface MovementContacts {
  blockedLeft: boolean;
  blockedRight: boolean;
  blockedUp: boolean;
  blockedDown: boolean;
  inWater: boolean;
  roughTerrain: boolean;
  x: number;
  y: number;
}

export interface MovementState {
  vx: number;
  vy: number;
  mode: MoveMode;
  facing: Facing;
  crouching: boolean;
  sprinting: boolean;
  inWater: boolean;
}

export interface MovementStepResult {
  state: MovementState;
  vx: number;
  vy: number;
  crouching: boolean;
}

export function createMovementState(): MovementState {
  return {
    vx: 0,
    vy: 0,
    mode: 'idle',
    facing: 's',
    crouching: false,
    sprinting: false,
    inWater: false,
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

export function normalizeMove(moveX: number, moveY: number): { x: number; y: number } {
  const length = Math.hypot(moveX, moveY);
  if (length <= 1e-6) return { x: 0, y: 0 };
  if (length <= 1) return { x: moveX, y: moveY };
  return { x: moveX / length, y: moveY / length };
}

export function isWaterTile(tile: number): boolean {
  return tile === WATER_TILE_ID;
}

export function isRoughTile(tile: number): boolean {
  return tile === SAND_TILE_ID || tile === CLAY_TILE_ID || tile === CAVE_TILE_ID;
}

export function facingFromVector(x: number, y: number, fallback: Facing = 's'): Facing {
  if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) return fallback;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'w' : 'e';
  return y < 0 ? 'n' : 's';
}

function targetSpeed(input: MovementInput, crouching: boolean, contacts: MovementContacts, config: MovementConfig): number {
  if (crouching) return config.crouchSpeed;
  if (contacts.inWater) return config.wadeSpeed;
  if (contacts.roughTerrain) return input.sprint ? config.roughSpeed * 1.15 : config.roughSpeed;
  if (input.sprint) return config.sprintSpeed;
  return config.walkSpeed;
}

function applyAxis(
  velocity: number,
  wish: number,
  target: number,
  reversing: boolean,
  dragging: boolean,
  dt: number,
  config: MovementConfig,
  drag: number,
): number {
  if (wish !== 0) {
    const accel = reversing ? config.turnAccel : config.accel;
    return approach(velocity, wish * target, accel * dt);
  }
  return approach(velocity, 0, (dragging ? drag : config.friction) * dt);
}

export function stepMovement(
  prev: MovementState,
  contacts: MovementContacts,
  input: MovementInput,
  dtMs: number,
  config: MovementConfig = DEFAULT_MOVEMENT_CONFIG,
): MovementStepResult {
  const dt = Math.max(0, dtMs) / 1000;
  const state: MovementState = { ...prev };
  const wish = normalizeMove(input.moveX, input.moveY);

  state.crouching = Boolean(input.crouch);
  state.inWater = contacts.inWater;
  state.sprinting = Boolean(input.sprint && !state.crouching && !contacts.inWater && (wish.x !== 0 || wish.y !== 0));

  const speed = targetSpeed(input, state.crouching, contacts, config);
  const drag = contacts.inWater ? config.waterDrag : contacts.roughTerrain ? config.roughDrag : config.friction;
  const reverseX = state.vx !== 0 && wish.x !== 0 && Math.sign(state.vx) !== Math.sign(wish.x);
  const reverseY = state.vy !== 0 && wish.y !== 0 && Math.sign(state.vy) !== Math.sign(wish.y);

  let vx = applyAxis(prev.vx, wish.x, speed, reverseX, contacts.inWater || contacts.roughTerrain, dt, config, drag);
  let vy = applyAxis(prev.vy, wish.y, speed, reverseY, contacts.inWater || contacts.roughTerrain, dt, config, drag);

  if (contacts.blockedLeft && vx < 0) vx = 0;
  if (contacts.blockedRight && vx > 0) vx = 0;
  if (contacts.blockedUp && vy < 0) vy = 0;
  if (contacts.blockedDown && vy > 0) vy = 0;

  if (wish.x !== 0 || wish.y !== 0) {
    state.facing = facingFromVector(wish.x, wish.y, state.facing);
  } else if (Math.hypot(vx, vy) > 12) {
    state.facing = facingFromVector(vx, vy, state.facing);
  }

  const moving = Math.hypot(vx, vy) > 8 || wish.x !== 0 || wish.y !== 0;
  if (state.crouching) state.mode = 'crouch';
  else if (contacts.inWater && moving) state.mode = 'wade';
  else if (state.sprinting) state.mode = 'sprint';
  else if (moving) state.mode = 'walk';
  else state.mode = 'idle';

  state.vx = vx;
  state.vy = vy;
  return { state, vx, vy, crouching: state.crouching };
}
