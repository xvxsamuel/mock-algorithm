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

export function titleShot(width: number, height: number, time: number) {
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
  const portrait = width < height;
  const colors: Vec3[] = [
    [0.71, 0.89, 1],
    [1, 0.68, 0.39],
    [0.62, 0.8, 1],
    [0.98, 0.61, 0.58],
    [0.62, 0.95, 0.93],
  ];
  const beat = time / 3.8;
  const index = Math.floor(beat) % colors.length;
  const tint = mix(
    colors[index],
    colors[(index + 1) % colors.length],
    smoothstep(0.77, 1, beat % 1),
  );
  return {
    eye,
    view,
    tint,
    shift: portrait ? 0 : -0.215,
    lift: portrait ? 0.405 : 0,
    focal: portrait
      ? Math.min(1.09, (width / height) * 2.35)
      : Math.min(1.81, (width / height) * 1.48),
  };
}
