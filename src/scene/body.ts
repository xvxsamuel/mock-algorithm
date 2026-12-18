import type { PersonaId } from "../algorithm/reflection";
import { addBodySurface, addCuff } from "./anatomy";
import { addFinger } from "./hand";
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
import {
  addEllipsoid,
  addRoundCone,
  addTube,
  type Mesh,
  type Paint,
} from "./mesh";
import { blendedBodyVisuals, blendedHandVisuals } from "./personaStyle";
import { MATERIAL } from "./shaders";

/* The seated body stays in hut-space while the phone moves. Continuous
   garment surfaces keep the shoulders, waist and bent knees soft in close-up. */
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

function addLeg(
  mesh: Mesh,
  x: number,
  side: number,
  cloth: Paint,
  sock: Paint,
  shoe: Paint,
): void {
  const hip: Vec3 = [x, 246, 372];
  const knee: Vec3 = [x + side * 12, 258, 196];
  const ankle: Vec3 = [x + side * 16, 30, 146];
  const hem = mix(knee, ankle, 0.88);
  addBodySurface(
    mesh,
    [
      { at: hip, width: 35, depth: 31 },
      { at: mix(hip, knee, 0.45), width: 32, depth: 28 },
      { at: mix(hip, knee, 0.84), width: 27, depth: 25 },
      { at: knee, width: 25, depth: 24 },
      { at: mix(knee, ankle, 0.18), width: 24, depth: 22 },
      { at: mix(knee, ankle, 0.43), width: 23, depth: 21 },
      { at: mix(knee, ankle, 0.75), width: 18, depth: 17 },
      { at: hem, width: 16, depth: 15 },
    ],
    cloth,
    [1, 0, 0],
    0.8,
  );
  addRoundCone(mesh, hem, ankle, 10.5, 9.5, sock, 20, 4);
  addEllipsoid(
    mesh,
    [ankle[0] + side * 2, 12, ankle[2] - 25],
    [17, 12, 36],
    shoe,
    28,
    7,
  );
  const sole: Paint = { ...shoe, color: scale(shoe.color, 0.7) };
  addEllipsoid(
    mesh,
    [ankle[0] + side * 2, 5, ankle[2] - 26],
    [17.5, 4, 36.5],
    sole,
    28,
    4,
  );
}

function addRestingHand(
  mesh: Mesh,
  wrist: Vec3,
  skin: Paint,
  persona: PersonaId | null,
  turned: number,
): void {
  const forward = normalize([0.18, -0.06, -1]);
  const across = normalize(cross(forward, [0, 1, 0]));
  const up = normalize(cross(across, forward));
  const at = (side: number, along: number, lift = 0): Vec3 =>
    add(
      wrist,
      add(scale(across, side), add(scale(forward, along), scale(up, lift))),
    );
  const palm = add(wrist, scale(forward, 14));
  const visuals = blendedHandVisuals(persona, turned);
  const nail: Paint = { color: visuals.nail, material: MATERIAL.plain };
  addBodySurface(
    mesh,
    [
      { at: at(0, -3), width: 7.5, depth: 4.3 },
      { at: at(0, 6), width: 9.5, depth: 4.8 },
      { at: palm, width: 12.2, depth: 4.6 },
      { at: at(0, 24), width: 11.5, depth: 3.6 },
      { at: at(0, 26), width: 8, depth: 1.5 },
    ],
    skin,
    across,
  );
  const lengths = [15, 20, 22, 20];
  for (let i = 0; i < 4; i++) {
    const offset = (i - 1.5) * 6.1;
    const root = add(add(palm, scale(forward, 8)), scale(across, offset));
    const direction = normalize(add(forward, scale(across, offset * 0.007)));
    const length = lengths[i];
    const radius = i === 0 ? 2.8 : 3.25;
    addFinger(
      mesh,
      [
        root,
        add(add(root, scale(direction, length * 0.46)), [0, -0.6, 0]),
        add(add(root, scale(direction, length * 0.78)), [0, -1.6, 0]),
        add(add(root, scale(direction, length)), [0, -3.2, 0]),
      ],
      [radius, radius * 0.94, radius * 0.83, radius * 0.72],
      up,
      visuals,
      0.65,
      skin,
      nail,
      visuals.ring && i === 1,
    );
  }
  // The thumb grows from the heel of the palm. Its broad, buried root forms
  // the thenar pad; a shallow diagonal replaces the old sideways hook.
  addFinger(
    mesh,
    [at(6.5, 5, -0.6), at(12, 11, -0.8), at(16, 19, -1.3), at(16.8, 25, -2)],
    [5.2, 4.3, 3.4, 2.9],
    normalize(add(scale(up, 0.8), scale(across, 0.6))),
    visuals,
    0.55,
    skin,
    nail,
  );
}

/** The seated body shares the phone hand's skin and persona palette. */
export function buildBody(
  mesh: Mesh,
  skin: Paint,
  persona: PersonaId | null = null,
  turned = 0,
  phone = restingPhone(),
): void {
  const palette = blendedBodyVisuals(persona, turned);
  const hand = blendedHandVisuals(persona, turned);
  const knit: Paint = {
    color: palette.top,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  const trim: Paint = { ...knit, color: palette.topDark };
  const trousers: Paint = {
    color: palette.trousers,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  const sock: Paint = {
    color: palette.sock,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  const shoe: Paint = { color: palette.shoe, material: MATERIAL.dusty };
  const cuff: Paint = { ...knit, color: hand.cuff };
  const mid = EYE[0];

  addEllipsoid(mesh, [mid, 250, 373], [66, 33, 52], trousers, 28, 7);
  addBodySurface(
    mesh,
    [
      { at: [mid, 257, 354], width: 54, depth: 36 },
      { at: [mid, 270, 350], width: 59, depth: 40 },
      { at: [mid, 301, 343], width: 62, depth: 45 },
      { at: [mid, 336, 347], width: 64, depth: 43 },
      { at: [mid, 367, 355], width: 67, depth: 38 },
      { at: [mid, 384, 359], width: 59, depth: 31 },
      { at: [mid, 398, 360], width: 35, depth: 23 },
      { at: [mid, 405, 360], width: 21, depth: 18 },
    ],
    knit,
    [1, 0, 0],
    0.75,
    32,
  );
  addBodySurface(
    mesh,
    [
      { at: [mid, 256, 354], width: 54.5, depth: 36.5 },
      { at: [mid, 261, 353], width: 57, depth: 38 },
      { at: [mid, 267, 351], width: 58.5, depth: 39.5 },
    ],
    trim,
    [1, 0, 0],
    0,
    32,
  );
  const collar = Array.from({ length: 41 }, (_, i): Vec3 => {
    const angle = (i / 40) * Math.PI * 2;
    return [
      mid + Math.cos(angle) * 22,
      404 + Math.sin(angle) * 2,
      360 + Math.sin(angle) * 18.5,
    ];
  });
  addTube(
    mesh,
    collar,
    collar.map(() => 2.1),
    trim,
    10,
    true,
  );

  addLeg(mesh, mid - 42, -1, trousers, sock, shoe);
  addLeg(mesh, mid + 42, 1, trousers, sock, shoe);

  const rightShoulder: Vec3 = [mid + 63, 373, 358];
  const elbow = transformPoint(phone, ELBOW);
  addEllipsoid(mesh, rightShoulder, [23, 22, 23], knit, 28, 7);
  addBodySurface(
    mesh,
    [
      { at: rightShoulder, width: 21, depth: 21 },
      { at: mix(rightShoulder, elbow, 0.5), width: 21, depth: 20 },
      { at: elbow, width: 16, depth: 16 },
    ],
    knit,
    [0, 0, 1],
    0.7,
  );
  addEllipsoid(mesh, elbow, [16, 16, 16], knit, 24, 6);

  const leftShoulder: Vec3 = [mid - 64, 373, 358];
  const leftElbow: Vec3 = [mid - 86, 304, 352];
  const leftWrist: Vec3 = [mid - 62, 292.5, 262];
  addEllipsoid(mesh, leftShoulder, [23, 22, 23], knit, 28, 7);
  addBodySurface(
    mesh,
    [
      { at: leftShoulder, width: 21, depth: 21 },
      { at: mix(leftShoulder, leftElbow, 0.55), width: 20.5, depth: 20 },
      { at: leftElbow, width: 17, depth: 16.5 },
      { at: mix(leftElbow, leftWrist, 0.3), width: 17.5, depth: 16 },
      { at: mix(leftElbow, leftWrist, 0.76), width: 13, depth: 12 },
      { at: leftWrist, width: 10.5, depth: 10.5 },
    ],
    knit,
    [0, 0, 1],
    0.85,
  );
  const direction = normalize(sub(leftWrist, leftElbow));
  addCuff(
    mesh,
    add(leftWrist, scale(direction, -6)),
    add(leftWrist, scale(direction, 2)),
    10.8,
    cuff,
  );
  const handWrist = add(leftWrist, scale(direction, 10));
  addRoundCone(mesh, leftWrist, handWrist, 7.9, 7.4, skin, 24, 4);
  addRestingHand(mesh, handWrist, skin, persona, turned);
}
