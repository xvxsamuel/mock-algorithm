import type { PersonaId } from "../algorithm/reflection";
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
import { blendedBodyVisuals } from "./personaStyle";
import { MATERIAL } from "./shaders";

/* The seated body under your eyes in static hut-space: starts in an everyday
   charcoal crewneck and denim, then morphs smoothly into the emerging persona's
   clothes as `turned` ramps from 0 -> 1. Drawn in its own hut-space Layer in
   renderer.ts so looking up never drags the torso forward. */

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

export const ELBOW: Vec3 = [40, -135, 44];

function sidesOf(axis: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(cross(axis, helper));
  return [u, cross(axis, u)];
}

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

function addLeg(
  mesh: Mesh,
  x: number,
  side: number,
  cloth: Paint,
  sock: Paint,
  shoe: Paint,
): void {
  const hip: Vec3 = [x, 246, 372];
  const knee: Vec3 = [x + side * 12, 262, 196];
  const ankle: Vec3 = [x + side * 16, 30, 146];
  addFacetStick(mesh, hip, knee, 34, 25, cloth, 7, side * 0.25);
  addFacetLump(mesh, knee, [26, 24, 25], cloth, 6, 3);
  addFacetStick(mesh, knee, mix(knee, ankle, 0.86), 22, 17, cloth, 6, 0.5);
  addFacetStick(mesh, mix(knee, ankle, 0.86), ankle, 11, 10, sock, 5);
  addFacetLump(
    mesh,
    [ankle[0] + side * 2, 13, ankle[2] - 30],
    [16, 13, 38],
    shoe,
    6,
    3,
  );
}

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

/** The seated body in static hut-space, sharing the hand's skin & persona palette. */
export function buildBody(
  mesh: Mesh,
  skin: Paint,
  persona: PersonaId | null = null,
  turned = 0,
): void {
  const palette = blendedBodyVisuals(persona, turned);
  const knit: Paint = { color: palette.top, material: MATERIAL.dusty };
  const knitDark: Paint = { ...knit, color: palette.topDark };
  const trousers: Paint = {
    color: palette.trousers,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  const sock: Paint = { color: palette.sock, material: MATERIAL.dusty };
  const shoe: Paint = {
    color: palette.shoe,
    material: MATERIAL.fabric,
    extra: [0, 0],
  };
  const button: Paint = { color: palette.button, material: MATERIAL.plain };
  const mid = EYE[0];

  addFacetLump(mesh, [mid, 250, 382], [66, 34, 54], trousers, 8, 4);
  addFacetLump(mesh, [mid, 300, 340], [62, 46, 50], knit, 8, 4);
  addFacetLump(mesh, [mid, 360, 348], [70, 40, 42], knit, 8, 4);
  addFacetStick(mesh, [mid, 394, 308], [mid, 262, 296], 5, 6, knitDark, 4);
  for (let i = 0; i < 4; i++) {
    const y = 372 - i * 30;
    const z = 306 - Math.sin((i / 3) * Math.PI) * 14;
    addFacetLump(mesh, [mid + 7, y, z], [3, 3, 2], button, 5, 2);
  }

  addLeg(mesh, mid - 44, -1, trousers, sock, shoe);
  addLeg(mesh, mid + 44, 1, trousers, sock, shoe);

  const rightShoulder: Vec3 = [mid + 72, 378, 362];
  const elbow = transformPoint(restingPhone(), ELBOW);
  addFacetLump(mesh, rightShoulder, [22, 20, 22], knit, 6, 3);
  addFacetStick(mesh, rightShoulder, elbow, 19, 16, knit, 6);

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
