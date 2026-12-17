import type { PersonaId } from "../algorithm/reflection";
import { PHONE, PHONE_CORNER } from "./layout";
import {
  add,
  cross,
  dot,
  mix,
  normalize,
  radians,
  scale,
  smoothstep,
  sub,
  type Mat4,
  type Vec3,
} from "./math";
import {
  addEllipsoid,
  addQuad,
  addRoundCone,
  addSlab,
  withTransform,
  type Mesh,
  type Paint,
} from "./mesh";
import { blendedHandVisuals, type HandVisuals } from "./personaStyle";
import { MATERIAL } from "./shaders";

/* Your right hand under the phone, seen from your own eyes.
   Starts as a clean neutral hand in an everyday charcoal crewneck; from
   arcProgress >= 0.30 (`turned = smoothstep(0.30, 0.95, arcProgress)`), it
   gradually morphs into whichever of the 7 ending personas your scrolling
   patterns are shaping. The seated body is built separately in static
   hut-space by `renderer.ts` so looking up never drags the torso forward. */

const SIDES = 12;
const ROWS = 3;

function cone(
  mesh: Mesh,
  a: Vec3,
  b: Vec3,
  ra: number,
  rb: number,
  paint: Paint,
): void {
  addRoundCone(mesh, a, b, ra, rb, paint, SIDES, ROWS);
}

function ball(mesh: Mesh, center: Vec3, radii: Vec3, paint: Paint): void {
  addEllipsoid(mesh, center, radii, paint, SIDES, ROWS);
}

function darker(paint: Paint, by: number, tint: Vec3 = [1, 1, 1]): Paint {
  return {
    ...paint,
    color: [
      paint.color[0] * by * tint[0],
      paint.color[1] * by * tint[1],
      paint.color[2] * by * tint[2],
    ],
  };
}

const HALF_WIDTH = PHONE.width / 2;
const HALF_HEIGHT = PHONE.height / 2;

type Joints = readonly [Vec3, Vec3, Vec3, Vec3];

type Finger = {
  joints: Joints;
  radii: readonly [number, number, number, number];
};

const BACK = -PHONE.depth;
const LEFT = -HALF_WIDTH;

function gripFinger(
  y: number,
  rise: number,
  radii: readonly [number, number, number, number],
): Finger {
  const press = 0.35;
  return {
    joints: [
      [-1, y, BACK - radii[0] + press],
      [LEFT - radii[1] * 0.62, y + rise * 0.35, BACK - radii[1] * 0.62],
      [LEFT - radii[2] + press, y + rise * 0.7, -1.4],
      [LEFT - radii[3] + 0.5, y + rise, 1.3],
    ],
    radii,
  };
}

const FINGERS: readonly Finger[] = [
  gripFinger(2, 6.4, [3.7, 3.45, 3.25, 3.05]),
  gripFinger(-5.6, 6.6, [3.8, 3.55, 3.35, 3.15]),
  gripFinger(-13.2, 6.2, [3.6, 3.35, 3.15, 2.95]),
  gripFinger(-20.2, 5.6, [3.1, 2.9, 2.7, 2.55]),
];

const THUMB: Joints = [
  [12, -31, -9],
  [20.1, -27, -3],
  [18.8, -19.5, 0.2],
  [18.1, -11.5, 0.9],
];
const THUMB_RADII = [5.2, 4.5, 4, 3.5] as const;
const THUMB_REACH = 42;
const THUMB_LIFT = 3;

export type HandState = {
  /** How far the hand has turned: 0 is neutral (yours), 1 is persona. */
  turned: number;
  /** Emerging or final persona driving the morph, or null while neutral. */
  persona: PersonaId | null;
  /** How far the thumb has come down on the glass: 0 is rest, 1 is on glass. */
  press: number;
  /** Where its tip touches the glass, in the phone's space (x, y). */
  tip: readonly [number, number];
};

function phoneOutline(): [number, number][] {
  const points: [number, number][] = [];
  const x = HALF_WIDTH - PHONE_CORNER;
  const y = HALF_HEIGHT - PHONE_CORNER;
  const corners = [
    [x, y, 0],
    [-x, y, 90],
    [-x, -y, 180],
    [x, -y, 270],
  ] as const;
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 6; i++) {
      const angle = radians(start + (i / 6) * 90);
      points.push([
        cx + Math.cos(angle) * PHONE_CORNER,
        cy + Math.sin(angle) * PHONE_CORNER,
      ]);
    }
  }
  return points;
}

function thumbOnGlass(x: number, y: number): Vec3[] {
  const root = THUMB[0];
  let tipX = x - root[0];
  let tipY = y - root[1];
  const reach = Math.hypot(tipX, tipY);
  if (reach > THUMB_REACH) {
    tipX *= THUMB_REACH / reach;
    tipY *= THUMB_REACH / reach;
  }
  const tip: Vec3 = [root[0] + tipX, root[1] + tipY, 3.9];
  const first: Vec3 = [
    20.4,
    Math.min(Math.max(-26.5 + (tip[1] + 15.5) * 0.2, -28), -22),
    -1.4,
  ];
  const middle: Vec3 = add(mix(first, tip, 0.5), [4.3, 1.2, 0]);
  return [root, first, [middle[0], middle[1], 4.6], tip];
}

function thumbAt(press: number, tip: readonly [number, number]): Vec3[] {
  const down = smoothstep(0, 1, press);
  const lift = THUMB_LIFT * Math.sin(Math.PI * down);
  const onGlass = thumbOnGlass(tip[0], tip[1]);
  return THUMB.map((joint, i) =>
    add(mix(joint, onGlass[i], down), [0, 0, i >= 2 ? lift : 0]),
  );
}

function addFinger(
  mesh: Mesh,
  joints: readonly Vec3[],
  radii: readonly number[],
  nailFaces: Vec3,
  visuals: HandVisuals,
  scaleFactor: number,
  skin: Paint,
  nail: Paint,
  withGoldRing = false,
): void {
  const points = [...joints];
  const [reachX, reachY, reachZ] = sub(points[3], points[2]);
  points[3] = add(
    points[3],
    scale(
      [Math.min(reachX, 0), reachY, reachZ],
      visuals.reachExtend * scaleFactor,
    ),
  );
  const thin = 0.98 - visuals.thinning * scaleFactor;
  for (let i = 0; i < 3; i++) {
    cone(
      mesh,
      points[i],
      points[i + 1],
      radii[i] * thin,
      radii[i + 1] * thin,
      skin,
    );
  }
  for (const i of [1, 2]) {
    const knuckle = radii[i] * visuals.knuckleScale;
    ball(mesh, points[i], [knuckle, knuckle, knuckle], skin);
  }

  // Optional gold band on ring finger for THE CUSTOMER
  if (withGoldRing) {
    const ringAt = mix(points[1], points[2], 0.45);
    const ringR = radii[1] * thin * 1.14;
    const gold: Paint = { color: [0.88, 0.72, 0.3], material: MATERIAL.plain };
    ball(mesh, ringAt, [ringR, ringR * 0.55, ringR], gold);
  }

  // Skin creases only appear when the persona has wrinkles (zero at Frame 0).
  if (visuals.creases > 0.08) {
    const crease = darker(skin, 1 - 0.32 * visuals.creases);
    const r = 0.14 + 0.12 * visuals.creases;
    for (const i of [1, 2]) {
      const axis = normalize(sub(points[i + 1], points[i - 1]));
      const out = normalize(sub(nailFaces, scale(axis, dot(nailFaces, axis))));
      const side = cross(axis, out);
      const knuckle = radii[i] * visuals.knuckleScale;
      for (const shift of [-0.55, 0.45]) {
        const middle = add(
          add(points[i], scale(out, knuckle * 0.97)),
          scale(axis, shift),
        );
        addRoundCone(
          mesh,
          add(middle, scale(side, -knuckle * 0.55)),
          add(middle, scale(side, knuckle * 0.5)),
          r,
          r,
          crease,
          5,
          1,
        );
      }
    }
  }

  const along = normalize(sub(points[3], points[2]));
  const up = normalize(sub(nailFaces, scale(along, dot(nailFaces, along))));
  const across = cross(along, up);
  const tip = radii[3] * thin;
  const long = tip * (0.56 + visuals.nailGrowth * scaleFactor);
  const middle = add(
    add(points[3], scale(along, long - tip * 0.95)),
    scale(up, tip * 0.93),
  );
  const frame: Mat4 = [...across, 0, ...up, 0, ...along, 0, ...middle, 1];
  withTransform(mesh, frame, () =>
    ball(mesh, [0, 0, 0], [tip * 0.7, tip * 0.26, long], nail),
  );
}

/** Skin paint helper shared between hand and static body layer. */
export function handSkinPaint(
  persona: PersonaId | null,
  turned: number,
): Paint {
  const visuals = blendedHandVisuals(persona, turned);
  return {
    color: visuals.skin,
    material: MATERIAL.skin,
    extra: [turned * (persona === "hermit" ? 1 : 0.45), 0],
  };
}

/** The phone and the right hand that holds it (body lives in its own static layer). */
export function buildHand(
  mesh: Mesh,
  { turned, persona, press, tip }: HandState,
): void {
  addSlab(mesh, phoneOutline(), -PHONE.depth, -0.05, {
    color: [0.09, 0.09, 0.1],
    material: MATERIAL.plain,
  });
  addQuad(
    mesh,
    [-HALF_WIDTH, -HALF_HEIGHT, 0],
    [HALF_WIDTH, -HALF_HEIGHT, 0],
    [HALF_WIDTH, HALF_HEIGHT, 0],
    [-HALF_WIDTH, HALF_HEIGHT, 0],
    { color: [0.1, 0.1, 0.11], material: MATERIAL.screen },
  );

  const visuals = blendedHandVisuals(persona, turned);
  const skin = handSkinPaint(persona, turned);
  const nail: Paint = {
    color: visuals.nail,
    material: MATERIAL.plain,
  };

  FINGERS.forEach((finger, idx) => {
    addFinger(
      mesh,
      finger.joints,
      finger.radii,
      [-0.45, 0, 0.9],
      visuals,
      1,
      skin,
      nail,
      visuals.ring && idx === 2,
    );
  });

  addFinger(
    mesh,
    thumbAt(press, tip),
    THUMB_RADII,
    [0.3, 0, 0.95],
    visuals,
    0.7,
    skin,
    nail,
  );

  ball(mesh, [5, -12, BACK - 4.6], [15, 20, 5], skin);
  ball(mesh, [15.5, -27, BACK - 3.4], [6.5, 9, 5], skin);
  ball(mesh, [8, -31, BACK - 5], [12, 6.5, 5.4], skin);

  const wrist: Vec3 = [10.5, -37, -9];
  const forearm: Vec3 = [22, -75, 10];
  const elbow: Vec3 = [40, -135, 44];
  cone(mesh, wrist, forearm, 7.6, 9, skin);
  ball(mesh, add(wrist, [5.5, -4, 1]), [3.2, 3.6, 3.2], skin);
  cone(mesh, mix(wrist, forearm, 0.44), mix(wrist, forearm, 0.56), 10.4, 10.4, {
    color: visuals.cuff,
    material: MATERIAL.dusty,
  });
  const cloth: Paint = { color: visuals.sleeve, material: MATERIAL.dusty };
  cone(mesh, mix(wrist, forearm, 0.55), elbow, 11.2, 14, cloth);
  cone(
    mesh,
    mix(wrist, forearm, 0.5),
    mix(wrist, forearm, 0.66),
    12,
    12,
    cloth,
  );
}
