import { ARM, EYE, HOLD_DEG } from "./layout";
import {
  add,
  cross,
  mix,
  multiply,
  normalize,
  radians,
  rotationX,
  scale,
  sub,
  transformPoint,
  translation,
  type Mat4,
  type Vec3,
} from "./math";
import { addTriangle, type Mesh, type Paint } from "./mesh";
import { MATERIAL } from "./shaders";

/* The body you look down at: an old man sunk into the couch, in a moss
   green cardigan, brown tweed trousers and worn slippers. It is built in
   the hut's own space, low-poly on purpose: few faces, each flat.

   The hut is not quite to scale (your eyes are close to the seat), so the
   body is fitted to it rather than to a real person: shoulders just under
   your eyes, the lap on the seat, the knees past its front edge, the feet
   on the floor. */

/** Where the phone is held when you are not looking up, without the
    slight sway of a living hand. The hand is built around it. */
export function restingPhone(): Mat4 {
  const dip = radians(HOLD_DEG);
  return multiply(
    translation([
      EYE[0],
      EYE[1] - ARM * Math.sin(dip),
      EYE[2] - ARM * Math.cos(dip),
    ]),
    rotationX(-dip),
  );
}

/** Where the hand's sleeve ends, in the phone's space: the right elbow. */
export const ELBOW: Vec3 = [40, -135, 44];

const CARDIGAN: Vec3 = [0.3, 0.34, 0.2];
const CARDIGAN_DARK: Vec3 = [0.22, 0.25, 0.15];
const TROUSERS: Vec3 = [0.42, 0.39, 0.33];
const SLIPPER: Vec3 = [0.32, 0.13, 0.11];
const SOCK: Vec3 = [0.5, 0.48, 0.44];
const BUTTON: Vec3 = [0.55, 0.45, 0.3];

/** Two directions square to `axis` and to each other. */
function sidesOf(axis: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(cross(axis, helper));
  return [u, cross(axis, u)];
}

/** A stick with flat sides from `a` to `b`, `ra` and `rb` thick, with flat
    ends. `twist` turns its sides so that two sticks do not line up. */
export function addFacetStick(
  mesh: Mesh,
  a: Vec3,
  b: Vec3,
  ra: number,
  rb: number,
  paint: Paint,
  sides = 6,
  twist = 0,
): void {
  const axis = normalize(sub(b, a));
  const [u, v] = sidesOf(axis);
  const ring = (center: Vec3, radius: number) =>
    Array.from({ length: sides }, (_, i): Vec3 => {
      const turn = ((i + twist) / sides) * Math.PI * 2;
      return add(
        center,
        add(
          scale(u, Math.cos(turn) * radius),
          scale(v, Math.sin(turn) * radius),
        ),
      );
    });
  const low = ring(a, ra);
  const high = ring(b, rb);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    addTriangle(mesh, low[i], low[j], high[j], paint);
    addTriangle(mesh, low[i], high[j], high[i], paint);
    addTriangle(mesh, a, low[j], low[i], paint);
    addTriangle(mesh, b, high[i], high[j], paint);
  }
}

/** A lump with flat faces: a ball squashed to `radii`. */
export function addFacetLump(
  mesh: Mesh,
  center: Vec3,
  radii: Vec3,
  paint: Paint,
  sides = 7,
  bands = 4,
): void {
  const at = (band: number, side: number): Vec3 => {
    const tilt = Math.PI * (band / bands);
    // Every other band is turned half a side, so the faces stagger.
    const turn = ((side + (band % 2) * 0.5) / sides) * Math.PI * 2;
    return [
      center[0] + Math.sin(tilt) * Math.cos(turn) * radii[0],
      center[1] + Math.cos(tilt) * radii[1],
      center[2] + Math.sin(tilt) * Math.sin(turn) * radii[2],
    ];
  };
  for (let band = 0; band < bands; band++) {
    for (let side = 0; side < sides; side++) {
      const next = side + 1;
      const a = at(band, side);
      const b = at(band, next);
      const c = at(band + 1, side);
      const d = at(band + 1, next);
      if (band > 0) addTriangle(mesh, a, b, c, paint);
      if (band < bands - 1) addTriangle(mesh, b, d, c, paint);
    }
  }
}

/** One leg, hip to slipper. `side` is -1 for the left leg, 1 the right. */
function addLeg(
  mesh: Mesh,
  x: number,
  side: number,
  cloth: Paint,
  sock: Paint,
  slipper: Paint,
): void {
  const hip: Vec3 = [x, 246, 372];
  const knee: Vec3 = [x + side * 12, 262, 196];
  const ankle: Vec3 = [x + side * 16, 30, 146];
  addFacetStick(mesh, hip, knee, 34, 25, cloth, 7, side * 0.25);
  addFacetLump(mesh, knee, [26, 24, 25], cloth, 6, 3);
  addFacetStick(mesh, knee, mix(knee, ankle, 0.86), 22, 17, cloth, 6, 0.5);
  // A grey sock between the turn-up and the slipper.
  addFacetStick(mesh, mix(knee, ankle, 0.86), ankle, 11, 10, sock, 5);
  addFacetLump(
    mesh,
    [ankle[0] + side * 2, 13, ankle[2] - 30],
    [16, 13, 38],
    slipper,
    6,
    3,
  );
}

/** One of your hands, at rest: a flat palm and four short fingers. */
function addRestingHand(
  mesh: Mesh,
  wrist: Vec3,
  forward: Vec3,
  skin: Paint,
): void {
  const palm = add(wrist, scale(forward, 14));
  addFacetLump(mesh, palm, [13, 6, 14], skin, 6, 3);
  const across = normalize(cross(forward, [0, 1, 0]));
  for (let i = 0; i < 4; i++) {
    const offset = (i - 1.5) * 6.2;
    const root = add(add(palm, scale(forward, 11)), scale(across, offset));
    const joint = add(add(root, scale(forward, 10)), [0, -0.5, 0]);
    const tip = add(
      add(joint, scale(forward, 8 - Math.abs(i - 1.5))),
      [0, -2.5, 0],
    );
    addFacetStick(mesh, root, joint, 3.2, 3, skin, 5, i * 0.3);
    addFacetStick(mesh, joint, tip, 3, 2.5, skin, 5, i * 0.3 + 0.5);
  }
  // The thumb, tucked along the inside.
  const thumbRoot = add(palm, scale(across, -13));
  addFacetStick(
    mesh,
    thumbRoot,
    add(add(thumbRoot, scale(forward, 14)), [0, -3, 0]),
    4,
    3,
    skin,
    5,
  );
}

/**
 * The body under your eyes, in the hut's space. `skin` is the same paint
 * as the hand that holds the phone, so both hands turn together.
 */
export function buildBody(mesh: Mesh, skin: Paint): void {
  const knit: Paint = { color: CARDIGAN, material: MATERIAL.dusty };
  const knitDark: Paint = { ...knit, color: CARDIGAN_DARK };
  const tweed: Paint = {
    color: TROUSERS,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  const sock: Paint = { color: SOCK, material: MATERIAL.dusty };
  const slipper: Paint = {
    color: SLIPPER,
    material: MATERIAL.fabric,
    extra: [0, 0],
  };
  const button: Paint = { color: BUTTON, material: MATERIAL.plain };
  const mid = EYE[0];

  // Hips sunk into the seat, a soft belly, a narrow chest, round shoulders.
  addFacetLump(mesh, [mid, 250, 382], [66, 34, 54], tweed, 8, 4);
  addFacetLump(mesh, [mid, 300, 340], [62, 46, 50], knit, 8, 4);
  addFacetLump(mesh, [mid, 360, 348], [70, 40, 42], knit, 8, 4);
  // The cardigan hangs open a little down the middle, with its buttons.
  addFacetStick(mesh, [mid, 394, 308], [mid, 262, 296], 5, 6, knitDark, 4);
  for (let i = 0; i < 4; i++) {
    const y = 372 - i * 30;
    const z = 306 - Math.sin((i / 3) * Math.PI) * 14;
    addFacetLump(mesh, [mid + 7, y, z], [3, 3, 2], button, 5, 2);
  }

  addLeg(mesh, mid - 44, -1, tweed, sock, slipper);
  addLeg(mesh, mid + 44, 1, tweed, sock, slipper);

  // The right arm comes down from the shoulder to the elbow, where the
  // sleeve of the hand that holds the phone takes over.
  const rightShoulder: Vec3 = [mid + 72, 378, 362];
  const elbow = transformPoint(restingPhone(), ELBOW);
  addFacetLump(mesh, rightShoulder, [22, 20, 22], knit, 6, 3);
  addFacetStick(mesh, rightShoulder, elbow, 19, 16, knit, 6);

  // The left arm hangs by your side, and its hand lies on top of your
  // thigh, the fingers flat along it towards the knee.
  const leftShoulder: Vec3 = [mid - 72, 378, 362];
  const leftElbow: Vec3 = [mid - 86, 304, 352];
  const leftWrist: Vec3 = [mid - 62, 298, 262];
  addFacetLump(mesh, leftShoulder, [22, 20, 22], knit, 6, 3);
  addFacetStick(mesh, leftShoulder, leftElbow, 19, 16, knit, 6);
  addFacetStick(mesh, leftElbow, leftWrist, 16, 13, knit, 6, 0.5);
  addFacetStick(
    mesh,
    mix(leftElbow, leftWrist, 0.96),
    add(leftWrist, [0, -2, -6]),
    9,
    8,
    skin,
    5,
  );
  addRestingHand(
    mesh,
    add(leftWrist, [1, -3, -8]),
    normalize([0.18, 0.05, -1]),
    skin,
  );
}
