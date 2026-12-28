/**
 * Pure, Phaser-free free-roam movement simulation for Veinforge.
 * Arcade Physics may own the body; this module owns X/Y velocity, facing, drag,
 * and axis-separated obstacle resolution.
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
export const BOULDER_TILE_ID = 11;
export const CLIFF_TILE_ID = 12;

/** Hitch / tab-out spikes are clamped so sprinting cannot skip a tile. */
export const MAX_DELTA_MS = 50;
export const MAX_SUBSTEP_PX = 6;
export const CORNER_NUDGE_STEPS = [2, 4, 6, 8] as const;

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

export interface Vec2 {
  x: number;
  y: number;
}

export interface SolidSampler {
  isSolidAt(x: number, y: number): boolean;
}

export interface WorldBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MovePose {
  x: number;
  y: number;
  vx: number;
  vy: number;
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

export function createMovementInput(): MovementInput {
  return { moveX: 0, moveY: 0, sprint: false, crouch: false };
}

export function createMovementContacts(): MovementContacts {
  return {
    blockedLeft: false,
    blockedRight: false,
    blockedUp: false,
    blockedDown: false,
    inWater: false,
    roughTerrain: false,
    x: 0,
    y: 0,
  };
}

export function createMovementStepResult(state: MovementState = createMovementState()): MovementStepResult {
  return { state, vx: 0, vy: 0, crouching: false };
}

export function createMovePose(x = 0, y = 0): MovePose {
  return { x, y, vx: 0, vy: 0 };
}

export function copyMovementState(target: MovementState, source: MovementState): MovementState {
  target.vx = source.vx;
  target.vy = source.vy;
  target.mode = source.mode;
  target.facing = source.facing;
  target.crouching = source.crouching;
  target.sprinting = source.sprinting;
  target.inWater = source.inWater;
  return target;
}

export function writeMovementInput(
  target: MovementInput,
  moveX: number,
  moveY: number,
  sprint: boolean,
  crouch: boolean,
): MovementInput {
  target.moveX = moveX;
  target.moveY = moveY;
  target.sprint = sprint;
  target.crouch = crouch;
  return target;
}

export function writeMovementContacts(
  target: MovementContacts,
  blockedLeft: boolean,
  blockedRight: boolean,
  blockedUp: boolean,
  blockedDown: boolean,
  inWater: boolean,
  roughTerrain: boolean,
  x: number,
  y: number,
): MovementContacts {
  target.blockedLeft = blockedLeft;
  target.blockedRight = blockedRight;
  target.blockedUp = blockedUp;
  target.blockedDown = blockedDown;
  target.inWater = inWater;
  target.roughTerrain = roughTerrain;
  target.x = x;
  target.y = y;
  return target;
}

export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampDeltaMs(dtMs: number): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return 0;
  return dtMs > MAX_DELTA_MS ? MAX_DELTA_MS : dtMs;
}

export function normalizeMove(moveX: number, moveY: number): Vec2 {
  return normalizeMoveInto({ x: 0, y: 0 }, moveX, moveY);
}

export function normalizeMoveInto(out: Vec2, moveX: number, moveY: number): Vec2 {
  const length = Math.hypot(moveX, moveY);
  if (length <= 1e-6) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  if (length <= 1) {
    out.x = moveX;
    out.y = moveY;
    return out;
  }
  out.x = moveX / length;
  out.y = moveY / length;
  return out;
}

export function isWaterTile(tile: number): boolean {
  return tile === WATER_TILE_ID;
}

export function isRoughTile(tile: number): boolean {
  return tile === SAND_TILE_ID || tile === CLAY_TILE_ID || tile === CAVE_TILE_ID || tile === BOULDER_TILE_ID;
}

export function facingFromVector(x: number, y: number, fallback: Facing = 's'): Facing {
  if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) return fallback;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'w' : 'e';
  return y < 0 ? 'n' : 's';
}

export function overlapsSolidBody(
  sampler: SolidSampler | undefined,
  x: number,
  y: number,
  radius: number,
  bounds?: WorldBounds,
): boolean {
  if (bounds) {
    if (x - radius < bounds.left || x + radius > bounds.right || y - radius < bounds.top || y + radius > bounds.bottom) {
      return true;
    }
  }
  if (!sampler) return false;
  return (
    sampler.isSolidAt(x, y) ||
    sampler.isSolidAt(x - radius, y - radius) ||
    sampler.isSolidAt(x + radius, y - radius) ||
    sampler.isSolidAt(x - radius, y + radius) ||
    sampler.isSolidAt(x + radius, y + radius) ||
    sampler.isSolidAt(x, y - radius) ||
    sampler.isSolidAt(x, y + radius) ||
    sampler.isSolidAt(x - radius, y) ||
    sampler.isSolidAt(x + radius, y)
  );
}

function tryCornerNudgeX(
  pose: MovePose,
  fromX: number,
  targetX: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): boolean {
  const prefer = pose.vy > 0 ? 1 : pose.vy < 0 ? -1 : 1;
  for (let i = 0; i < CORNER_NUDGE_STEPS.length; i++) {
    const nudge = CORNER_NUDGE_STEPS[i]!;
    for (let pass = 0; pass < 2; pass++) {
      const dir = pass === 0 ? prefer : -prefer;
      const ny = pose.y + dir * nudge;
      if (
        !overlapsSolidBody(sampler, fromX, ny, radius, bounds) &&
        !overlapsSolidBody(sampler, targetX, ny, radius, bounds)
      ) {
        pose.x = targetX;
        pose.y = ny;
        return true;
      }
    }
  }
  return false;
}

function tryCornerNudgeY(
  pose: MovePose,
  fromY: number,
  targetY: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): boolean {
  const prefer = pose.vx > 0 ? 1 : pose.vx < 0 ? -1 : 1;
  for (let i = 0; i < CORNER_NUDGE_STEPS.length; i++) {
    const nudge = CORNER_NUDGE_STEPS[i]!;
    for (let pass = 0; pass < 2; pass++) {
      const dir = pass === 0 ? prefer : -prefer;
      const nx = pose.x + dir * nudge;
      if (
        !overlapsSolidBody(sampler, nx, fromY, radius, bounds) &&
        !overlapsSolidBody(sampler, nx, targetY, radius, bounds)
      ) {
        pose.x = nx;
        pose.y = targetY;
        return true;
      }
    }
  }
  return false;
}

function pushOutX(
  pose: MovePose,
  dx: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): void {
  const step = dx > 0 ? -1 : dx < 0 ? 1 : pose.vx >= 0 ? -1 : 1;
  for (let i = 0; i < 48; i++) {
    if (!overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) return;
    pose.x += step;
  }
}

function pushOutY(
  pose: MovePose,
  dy: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): void {
  const step = dy > 0 ? -1 : dy < 0 ? 1 : pose.vy >= 0 ? -1 : 1;
  for (let i = 0; i < 48; i++) {
    if (!overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) return;
    pose.y += step;
  }
}

function resolveAxisX(
  pose: MovePose,
  dx: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): void {
  if (dx === 0) {
    if (overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) {
      pushOutX(pose, pose.vx, radius, sampler, bounds);
    }
    return;
  }

  const fromX = pose.x;
  const targetX = fromX + dx;
  pose.x = targetX;
  if (!overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) return;

  pose.x = fromX;
  if (tryCornerNudgeX(pose, fromX, targetX, radius, sampler, bounds)) return;

  pose.x = targetX;
  pushOutX(pose, dx, radius, sampler, bounds);
  pose.vx = 0;
}

function resolveAxisY(
  pose: MovePose,
  dy: number,
  radius: number,
  sampler: SolidSampler | undefined,
  bounds: WorldBounds | undefined,
): void {
  if (dy === 0) {
    if (overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) {
      pushOutY(pose, pose.vy, radius, sampler, bounds);
    }
    return;
  }

  const fromY = pose.y;
  const targetY = fromY + dy;
  pose.y = targetY;
  if (!overlapsSolidBody(sampler, pose.x, pose.y, radius, bounds)) return;

  pose.y = fromY;
  if (tryCornerNudgeY(pose, fromY, targetY, radius, sampler, bounds)) return;

  pose.y = targetY;
  pushOutY(pose, dy, radius, sampler, bounds);
  pose.vy = 0;
}

/**
 * Axis-separated tile collision with push-out, corner sliding, and substeps.
 * Resolves the dominant velocity axis first so tangential momentum is kept.
 * Mutates `pose` in place so the hot path can reuse one buffer.
 */
export function resolveFreeRoamMove(
  pose: MovePose,
  dtSec: number,
  radius: number,
  sampler?: SolidSampler,
  bounds?: WorldBounds,
): MovePose {
  const dt = dtSec > 0 ? dtSec : 0;
  const travel = Math.hypot(pose.vx, pose.vy) * dt;
  const steps = Math.max(1, Math.ceil(travel / MAX_SUBSTEP_PX));
  const stepDt = dt / steps;
  const yFirst = Math.abs(pose.vy) > Math.abs(pose.vx);

  for (let i = 0; i < steps; i++) {
    if (yFirst) {
      resolveAxisY(pose, pose.vy * stepDt, radius, sampler, bounds);
      resolveAxisX(pose, pose.vx * stepDt, radius, sampler, bounds);
    } else {
      resolveAxisX(pose, pose.vx * stepDt, radius, sampler, bounds);
      resolveAxisY(pose, pose.vy * stepDt, radius, sampler, bounds);
    }
  }

  if (bounds) {
    pose.x = clamp(pose.x, bounds.left + radius, bounds.right - radius);
    pose.y = clamp(pose.y, bounds.top + radius, bounds.bottom - radius);
  }
  return pose;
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

const scratchWish: Vec2 = { x: 0, y: 0 };

function integrateMovement(
  state: MovementState,
  contacts: MovementContacts,
  input: MovementInput,
  dtMs: number,
  config: MovementConfig,
): void {
  const dt = clampDeltaMs(dtMs) / 1000;
  const wish = normalizeMoveInto(scratchWish, input.moveX, input.moveY);

  state.crouching = Boolean(input.crouch);
  state.inWater = contacts.inWater;
  state.sprinting = Boolean(input.sprint && !state.crouching && !contacts.inWater && (wish.x !== 0 || wish.y !== 0));

  const speed = targetSpeed(input, state.crouching, contacts, config);
  const drag = contacts.inWater ? config.waterDrag : contacts.roughTerrain ? config.roughDrag : config.friction;
  const reverseX = state.vx !== 0 && wish.x !== 0 && Math.sign(state.vx) !== Math.sign(wish.x);
  const reverseY = state.vy !== 0 && wish.y !== 0 && Math.sign(state.vy) !== Math.sign(wish.y);

  let vx = applyAxis(state.vx, wish.x, speed, reverseX, contacts.inWater || contacts.roughTerrain, dt, config, drag);
  let vy = applyAxis(state.vy, wish.y, speed, reverseY, contacts.inWater || contacts.roughTerrain, dt, config, drag);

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
}

/** Mutates `state` in place. Used by the Phaser controller hot path. */
export function stepMovementInPlace(
  state: MovementState,
  contacts: MovementContacts,
  input: MovementInput,
  dtMs: number,
  config: MovementConfig = DEFAULT_MOVEMENT_CONFIG,
): MovementState {
  integrateMovement(state, contacts, input, dtMs, config);
  return state;
}

export function stepMovement(
  prev: MovementState,
  contacts: MovementContacts,
  input: MovementInput,
  dtMs: number,
  config: MovementConfig = DEFAULT_MOVEMENT_CONFIG,
  out?: MovementStepResult,
): MovementStepResult {
  const result = out ?? createMovementStepResult();
  if (result.state !== prev) copyMovementState(result.state, prev);
  integrateMovement(result.state, contacts, input, dtMs, config);
  result.vx = result.state.vx;
  result.vy = result.state.vy;
  result.crouching = result.state.crouching;
  return result;
}
