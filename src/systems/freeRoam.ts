/** Top-down free-roam movement. No gravity, jump, or side-view floor. */

export interface FreeRoamConfig {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  accel: number;
  friction: number;
}

export const DEFAULT_FREE_ROAM_CONFIG: FreeRoamConfig = {
  walkSpeed: 168,
  sprintSpeed: 268,
  crouchSpeed: 86,
  accel: 920,
  friction: 1100
};

export interface FreeRoamInput {
  moveX: -1 | 0 | 1;
  moveY: -1 | 0 | 1;
  sprint: boolean;
  crouch: boolean;
}

export interface FreeRoamState {
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
}

export function createFreeRoamState(): FreeRoamState {
  return { vx: 0, vy: 0, facingX: 0, facingY: 1 };
}

function approach(value: number, target: number, delta: number): number {
  if (value < target) return Math.min(target, value + delta);
  if (value > target) return Math.max(target, value - delta);
  return target;
}

export function stepFreeRoam(
  state: FreeRoamState,
  input: FreeRoamInput,
  dtMs: number,
  config: FreeRoamConfig = DEFAULT_FREE_ROAM_CONFIG
): FreeRoamState {
  const dt = Math.max(0, dtMs) / 1000;
  const speed = input.crouch ? config.crouchSpeed : input.sprint ? config.sprintSpeed : config.walkSpeed;
  let { vx, vy, facingX, facingY } = state;
  const moving = input.moveX !== 0 || input.moveY !== 0;
  const length = Math.hypot(input.moveX, input.moveY) || 1;
  const targetX = moving ? (input.moveX / length) * speed : 0;
  const targetY = moving ? (input.moveY / length) * speed : 0;
  const rate = moving ? config.accel : config.friction;
  vx = approach(vx, targetX, rate * dt);
  vy = approach(vy, targetY, rate * dt);
  if (moving) {
    facingX = input.moveX;
    facingY = input.moveY;
  }
  return { vx, vy, facingX, facingY };
}

export function distance2d(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function inRange2d(ax: number, ay: number, bx: number, by: number, range: number): boolean {
  return distance2d(ax, ay, bx, by) <= range;
}
