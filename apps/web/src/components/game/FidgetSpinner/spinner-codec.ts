import {
  FIXED_DT,
  FRICTION_BASE,
  VELOCITY_THRESHOLD,
} from "@/lib/physics";
import type { StateComputer } from "@/lib/sync";

// Binary message types
const MSG_GRAB = 0;
const MSG_DRAG = 1;
const MSG_RELEASE = 2;

// type(1) + timestamp(8) + rotation(8) + velocity(8, not on grab) + player(4)
const encodeBuffer = new ArrayBuffer(29);
const encodeView = new DataView(encodeBuffer);

/**
 * Spinner event types.
 */
export type SpinnerAction = { rotation: number } & (
  | { type: "grab" }
  | { type: "drag" | "release"; velocity: number }
);

export type SpinnerEvent = SpinnerAction & {
  timestamp: number;
  /** Who sent it. Relayed messages lose their sender, so it travels in the event */
  player: number;
};

/**
 * Spinner state at a point in time.
 */
export interface SpinnerState {
  rotation: number;
  velocity: number;
}

/**
 * Encode spinner event to binary.
 * Returns a slice copy for safe async sending.
 */
export function encodeSpinnerEvent(event: SpinnerEvent): ArrayBuffer {
  encodeView.setFloat64(1, event.timestamp, true);
  encodeView.setFloat64(9, event.rotation, true);

  if (event.type === "grab") {
    encodeView.setUint8(0, MSG_GRAB);
    encodeView.setUint32(17, event.player, true);
    return encodeBuffer.slice(0, 21);
  }

  encodeView.setUint8(0, event.type === "drag" ? MSG_DRAG : MSG_RELEASE);
  encodeView.setFloat64(17, event.velocity, true);
  encodeView.setUint32(25, event.player, true);
  return encodeBuffer.slice(0, 29);
}

/** Far more than anyone could reach */
const MAX_ROTATION = 1e9;
const MAX_VELOCITY = 1000;

const isWithin = (value: number, max: number) => Math.abs(value) <= max;

/**
 * Decode binary to spinner event, or null if it doesn't make sense.
 */
export function decodeSpinnerEvent(buffer: ArrayBuffer): SpinnerEvent | null {
  if (buffer.byteLength < 17) return null;
  const view = new DataView(buffer);
  const type = view.getUint8(0);
  const timestamp = view.getFloat64(1, true);
  const rotation = view.getFloat64(9, true);
  if (!isWithin(timestamp, Number.MAX_SAFE_INTEGER) || !isWithin(rotation, MAX_ROTATION)) return null;

  // Tabs still running an older build don't send a player
  const playerAt = (offset: number) =>
    view.byteLength >= offset + 4 ? view.getUint32(offset, true) : 0;

  if (type === MSG_GRAB) {
    return { type: "grab", timestamp, rotation, player: playerAt(17) };
  }
  if ((type === MSG_DRAG || type === MSG_RELEASE) && view.byteLength >= 25) {
    const velocity = view.getFloat64(17, true);
    if (!isWithin(velocity, MAX_VELOCITY)) return null;
    return {
      type: type === MSG_DRAG ? "drag" : "release",
      timestamp,
      rotation,
      velocity,
      player: playerAt(25),
    };
  }
  return null;
}

/**
 * Deterministically compute spinner state from a release event.
 * Uses fixed timestep to ensure identical results across clients.
 */
function computeStateFromRelease(
  event: { rotation: number; velocity: number; timestamp: number },
  now: number
): SpinnerState {
  // Clamp elapsed to 0 if timestamp is in the future (network jitter, clock skew)
  const elapsed = Math.max(0, (now - event.timestamp) / 1000);

  let velocity = event.velocity;
  let rotation = event.rotation;

  // Simulate physics with fixed timestep for determinism
  const steps = Math.floor(elapsed / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    const speed = Math.abs(velocity);
    const frictionFactor = Math.max(FRICTION_BASE - speed * 0.0001, 0.995);
    velocity *= frictionFactor;

    if (Math.abs(velocity) < VELOCITY_THRESHOLD) {
      velocity = 0;
      break;
    }

    rotation -= velocity * FIXED_DT;
  }

  // Handle remaining fractional step
  const remainingTime = elapsed - steps * FIXED_DT;
  if (remainingTime > 0 && velocity !== 0) {
    rotation -= velocity * remainingTime;
  }

  return { rotation, velocity };
}

/**
 * StateComputer for spinner state.
 */
export const spinnerStateComputer: StateComputer<SpinnerEvent, SpinnerState> = {
  compute(event: SpinnerEvent, now: number): SpinnerState {
    if (event.type === "grab") {
      return { rotation: event.rotation, velocity: 0 };
    }

    if (event.type === "drag") {
      return { rotation: event.rotation, velocity: event.velocity };
    }

    // Release event - compute current state from physics
    return computeStateFromRelease(event, now);
  },

  initialState(): SpinnerState {
    return { rotation: 0, velocity: 0 };
  },
};
