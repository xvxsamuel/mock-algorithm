import { EYE } from "./layout";
import { addRoundCone, addTriangle, type Mesh, type Paint } from "./mesh";
import {
  cross,
  dot,
  mix,
  multiply,
  normalize,
  radians,
  rotationX,
  rotationY,
  scale,
  scaling,
  smoothstep,
  sub,
  transformPoint,
  translation,
  type Mat4,
  type Vec3,
} from "./math";
import { MATERIAL } from "./shaders";

// The title is another shot of the occupied couch. Keep the elbow attached
// to the same arm when the phone is held further down, over the lap.
export const TITLE_PHONE = multiply(
  translation([EYE[0] + 4, 368, 190]),
  multiply(rotationY(radians(15)), rotationX(radians(-49))),
);
export const TITLE_FACE: Vec3 = [EYE[0], 447, 313];
const PIVOT: Vec3 = [EYE[0], 458, 339];
const HEAD = [
  translation(PIVOT),
  rotationX(radians(-31)),
  rotationY(Math.PI),
  scaling(0.39, 0.39, 0.39),
].reduce(multiply);

export function addTitleHead(mesh: Mesh, model: ArrayBuffer, skin: Paint) {
  // The same interleaved triangle stream as the reflection shader.
  const data = new DataView(model);
  const position = (i: number): Vec3 => [
    data.getInt16(i, true) / 32,
    data.getInt16(i + 2, true) / 32,
    data.getInt16(i + 4, true) / 32,
  ];
  addRoundCone(mesh, [EYE[0], 397, 360], PIVOT, 18, 19, skin, 14, 3);
  for (let i = 0; i + 48 <= model.byteLength; i += 48) {
    const a = position(i),
      b = position(i + 16),
      c = position(i + 32);
    // The bust below the jaw would duplicate the seated body's shoulders.
    if (Math.min(a[1], b[1], c[1]) < -128) continue;
    addTriangle(
      mesh,
      transformPoint(HEAD, a),
      transformPoint(HEAD, b),
      transformPoint(HEAD, c),
      {
        color: [
          data.getUint8(i + 12) / 255,
          data.getUint8(i + 13) / 255,
          data.getUint8(i + 14) / 255,
        ],
        material:
          data.getInt16(i + 6, true) === 12 ? MATERIAL.metal : MATERIAL.plain,
      },
    );
  }
}

// End time and emitted RGB of each shot on the phone. A few dark cuts
// between longer, brighter holds keep it from looking like a colour wheel.
const SHOTS: [number, Vec3][] = [
  [0.94, [0.88, 1.35, 1.98]],
  [1.32, [0.44, 0.53, 1.37]],
  [2.05, [1.35, 0.7, 1.95]],
  [2.38, [1.13, 0.44, 0.83]],
  [2.99, [1.89, 0.76, 0.58]],
  [3.84, [0.49, 1.58, 1.53]],
  [4.24, [0.3, 0.88, 1.27]],
  [4.92, [1.13, 1.52, 1.86]],
  [5.43, [1.61, 0.61, 1.28]],
  [5.76, [0.71, 0.48, 1.09]],
  [6.55, [0.51, 0.94, 1.94]],
  [7.09, [1.7, 1.13, 0.54]],
  [7.48, [0.99, 0.54, 0.65]],
  [8.14, [0.54, 1.34, 1.11]],
  [8.68, [0.51, 0.61, 1.43]],
];

/** Seconds from power-on. The screen, face, dust and spill share this light. */
function titleLight(seconds: number): Vec3 {
  if (seconds < 0) return [0, 0, 0];
  // Hold the first blue reveal. After that the cuts keep coming,
  // even when the menu has been idle for a long time.
  const cuts = seconds + 0.38 * Math.max(0, seconds - 0.83);
  const loop = cuts % SHOTS[SHOTS.length - 1][0];
  const index = SHOTS.findIndex(([end]) => loop < end);
  const [end, color] = SHOTS[index];
  const next = SHOTS[(index + 1) % SHOTS.length][1];
  const tint = mix(color, next, smoothstep(end - 0.13, end, loop));
  // A second, quieter colour change within each hold, like movement
  // inside a clip. Keep the light on the face and the glass in sync.
  const spill = SHOTS[(index + 4) % SHOTS.length][1];
  const pulse =
    0.22 *
    smoothstep(0.6, 1, seconds) *
    (0.5 + 0.5 * Math.sin(seconds * 22.4 + Math.sin(seconds * 7.3)));

  // One cold flare, a brief sag, then the smaller changes in exposure
  // within a shot. The screen never blinks back to black.
  const wake =
    smoothstep(0, 0.055, seconds) *
    (1.28 -
      0.69 * smoothstep(0.07, 0.15, seconds) +
      0.41 * smoothstep(0.15, 0.29, seconds));
  const flicker =
    1 +
    0.13 * Math.sin(seconds * 12.7) +
    0.055 * Math.sin(seconds * 29.3 + Math.sin(seconds * 5.2));
  return scale(mix(tint, spill, pulse), wake * flicker);
}

// Hold black, let the cabin emerge, then switch on the phone. Leave the
// subject alone in the beam for a moment before the lettering appears.
const POWER_ON = 1.9;
export const TITLE_STILL = POWER_ON + 0.35;

export function titleOpening(elapsed: number) {
  return {
    opacity: smoothstep(0.33, 1.68, elapsed),
    glow: titleLight(elapsed - POWER_ON),
    showMenu: elapsed >= POWER_ON + 0.32,
  };
}

export function titleShot(width: number, height: number) {
  const eye: Vec3 = [216, 476, 87];
  const back = normalize(sub(eye, [-20, 379, 288]));
  const right = normalize(cross([0, 1, 0], back));
  const up = cross(back, right);
  const view: Mat4 = [
    right[0],
    up[0],
    back[0],
    0,
    right[1],
    up[1],
    back[1],
    0,
    right[2],
    up[2],
    back[2],
    0,
    -dot(right, eye),
    -dot(up, eye),
    -dot(back, eye),
    1,
  ];
  const aspect = width / height;
  const portrait = aspect <= 1;
  return {
    eye,
    // Keep the lit screen in view as the player faces the menu on the left.
    view: portrait ? view : multiply(scaling(-1, 1, 1), view),
    // Give the narrower face a little more distance from centre than the logo.
    shift: portrait ? 0 : Math.min(0.26, 0.52 / aspect),
    // Frame the lit face opposite the eye and the phone beside the choices.
    lift: portrait ? 0.37 : -0.25,
    focal: portrait
      ? Math.min(1.09, aspect * 2.35)
      : Math.min(1.92, aspect * 1.42),
  };
}
