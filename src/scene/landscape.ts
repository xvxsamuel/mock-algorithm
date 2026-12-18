import { lerp, smoothstep } from "./math";

/** A brief rise into the left pane when Play is pressed. The sun then
 * settles behind the hills as the session progresses, even on a gentler run. */
export function sunAt(seconds: number, sunset: number) {
  const rise = smoothstep(0, 5, seconds);
  const descent = smoothstep(0.06, 0.72, sunset);
  const height = rise * (1 - descent);
  return {
    x: lerp(0.27, 0.34, sunset),
    y: lerp(0.23, 0.407, height),
    low: 1 - height,
    beamStrength: lerp(0.32, 1, rise),
    coral: smoothstep(0.06, 0.45, sunset),
    visible: 1 - smoothstep(0.42, 0.77, sunset),
  };
}
