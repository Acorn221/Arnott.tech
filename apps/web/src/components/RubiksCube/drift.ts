import { Quaternion, Vector3 } from "three";

/** Stays still this long after anyone's moved it, so it doesn't come apart between turns */
export const IN_USE_SECONDS = 5;

const IDLE = { spin: 0.32, sway: 0.16, swaySpeed: 0.55, bob: 0.05, bobSpeed: 1.3 };
/** How quickly it gets up to speed */
const EASE = 1.5;

/** Where the cube's most vertical axis points */
const getUpright = (view: Quaternion) => {
  const [up] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]
    .map((axis) => axis.applyQuaternion(view))
    .sort((a, b) => Math.abs(b.y) - Math.abs(a.y));
  return up.y < 0 ? up.negate() : up;
};

/**
 * How the cube drifts around once it's left alone. It only depends on how it was left
 * and how long ago, so everyone sees the same thing whenever they turn up.
 */
export const getDrift = (view: Quaternion, secondsSince: number) => {
  const seconds = secondsSince - IN_USE_SECONDS;
  if (seconds <= 0) return { orientation: view.clone(), lift: 0 };
  const strength = 1 - Math.exp(-EASE * seconds);
  const time = seconds - strength / EASE;
  const spin = new Quaternion().setFromAxisAngle(getUpright(view), time * IDLE.spin);
  const sway = new Quaternion().setFromAxisAngle(
    new Vector3(1, 0, 0),
    Math.sin(time * IDLE.swaySpeed) * IDLE.sway,
  );
  return {
    orientation: sway.multiply(spin).multiply(view).normalize(),
    lift: Math.sin(time * IDLE.bobSpeed) * IDLE.bob * strength,
  };
};
