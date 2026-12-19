import type { PersonaId } from "../algorithm/reflection";
import { addBodySurface, addCuff } from "./anatomy";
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
  type Vec3,
} from "./math";
import {
  addEllipsoid,
  addQuad,
  addRoundCone,
  addSlab,
  addSurface,
  addTube,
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

const SIDES = 14;
const ROWS = 4;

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
  curl: number,
  radii: readonly [number, number, number, number],
): Finger {
  const press = 0.35;
  return {
    joints: [
      [-1, y, BACK - radii[0] + press],
      [LEFT - radii[1] * 0.62, y + rise * 0.6, BACK - radii[1] * 0.62],
      // Curl over the edge, with the last joint pointing slightly down.
      [LEFT - radii[2] + press, y + rise, -0.8],
      [LEFT - radii[3] + curl, y + rise - 0.32 * curl, 0.7],
    ],
    radii,
  };
}

const FINGERS: readonly Finger[] = [
  gripFinger(2, 6.4, 1.4, [3.25, 3, 2.75, 2.45]),
  gripFinger(-4.6, 6.1, 1.7, [3.35, 3.1, 2.85, 2.55]),
  gripFinger(-11, 5.8, 1.5, [3.1, 2.85, 2.65, 2.35]),
  gripFinger(-16.7, 5.6, 1, [2.65, 2.45, 2.2, 1.95]),
];

const THUMB: Joints = [
  [12, -31, -9],
  [19, -27, -3],
  [18.6, -19.5, 0.2],
  [17.1, -12, 0.9],
];
const THUMB_RADII = [4.6, 3.85, 3.3, 2.9] as const;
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
  const tip: Vec3 = [root[0] + tipX, root[1] + tipY, THUMB_RADII[3]];
  const first: Vec3 = [
    19.3,
    Math.min(Math.max(-26.5 + (tip[1] + 15.5) * 0.2, -28), -22),
    -1.4,
  ];
  const middle: Vec3 = add(mix(first, tip, 0.5), [4.3, 1.2, 0]);
  return [root, first, [middle[0], middle[1], 3.9], tip];
}

function thumbAt(press: number, tip: readonly [number, number]): Vec3[] {
  const down = smoothstep(0, 1, press);
  const lift = THUMB_LIFT * Math.sin(Math.PI * down);
  const onGlass = thumbOnGlass(tip[0], tip[1]);
  return THUMB.map((joint, i) =>
    add(mix(joint, onGlass[i], down), [0, 0, i >= 2 ? lift : 0]),
  );
}

export function addFinger(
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
  const jointRadius = (i: number) =>
    radii[i] *
    (i === 1 || i === 2 ? thin * 0.45 + visuals.knuckleScale * 0.55 : thin);
  const along = normalize(sub(points[3], points[2]));
  const tip = radii[3] * thin;
  // One continuous finger replaces the intersecting capsules and knuckle
  // balls. Its rounded pad closes beyond the final joint without a hard seam.
  addBodySurface(
    mesh,
    [
      ...points.map((at, i) => ({
        at,
        width: jointRadius(i),
        depth: jointRadius(i) * 0.94,
      })),
      {
        at: add(points[3], scale(along, tip * 0.58)),
        width: tip * 0.8,
        depth: tip * 0.73,
      },
      {
        at: add(points[3], scale(along, tip * 0.86)),
        width: tip * 0.48,
        depth: tip * 0.42,
      },
      { at: add(points[3], scale(along, tip)), width: 0.02, depth: 0.02 },
    ],
    skin,
    normalize(cross(along, nailFaces)),
    0,
    SIDES,
    3,
  );

  // Optional gold band on ring finger for THE CUSTOMER
  if (withGoldRing) {
    const ringAt = mix(points[1], points[2], 0.45);
    const ringR = radii[1] * thin * 1.14;
    const gold: Paint = {
      color: [0.88, 0.72, 0.3],
      material: MATERIAL.metal,
      extra: [1, 0],
    };
    const direction = normalize(sub(points[2], points[1]));
    addBodySurface(
      mesh,
      [
        { at: add(ringAt, scale(direction, -0.8)), width: ringR, depth: ringR },
        { at: ringAt, width: ringR + 0.2, depth: ringR + 0.2 },
        { at: add(ringAt, scale(direction, 0.8)), width: ringR, depth: ringR },
      ],
      gold,
      nailFaces,
      0,
      24,
      2,
    );
  }

  // Faint natural joint creases deepen with the persona's existing ageing.
  {
    const crease = darker(skin, 0.95 - 0.24 * visuals.creases);
    const r = 0.06 + 0.1 * visuals.creases;
    for (const i of [1, 2]) {
      const axis = normalize(sub(points[i + 1], points[i - 1]));
      const out = normalize(sub(nailFaces, scale(axis, dot(nailFaces, axis))));
      const side = cross(axis, out);
      const knuckle = jointRadius(i);
      for (const shift of [-0.55, 0.45]) {
        const middle = add(points[i], scale(axis, shift));
        const arc = Array.from({ length: 7 }, (_, j): Vec3 => {
          const angle = (j / 6 - 0.5) * 1.1;
          return add(
            middle,
            add(
              scale(out, Math.cos(angle) * knuckle * 0.95),
              scale(side, Math.sin(angle) * knuckle),
            ),
          );
        });
        addTube(
          mesh,
          arc,
          arc.map(() => r),
          crease,
          6,
        );
      }
    }
  }

  const up = normalize(sub(nailFaces, scale(along, dot(nailFaces, along))));
  const across = cross(up, along);
  const growth = visuals.nailGrowth * scaleFactor;
  // The cuticle stays buried in the finger. The plate arches across the
  // pad and slopes down towards its free edge, even as the nail grows.
  const plate = [
    [-0.82, 0, 1.01],
    [-0.67, 0.46, 1.09],
    [-0.4, 0.56, 1.1],
    [0, 0.57, 1.06],
    [0.38 + growth, 0.53, 0.97 - growth * 0.2],
    [0.58 + growth, 0.45, 0.89 - growth * 0.2],
    [0.66 + growth, 0, 0.82 - growth * 0.2],
  ];
  const rows = plate.map(([length, width, height]) => {
    const center = add(points[3], scale(along, length * tip));
    return Array.from({ length: 13 }, (_, j) => {
      const angle = ((j % 12) * Math.PI) / 6;
      const x = width * Math.cos(angle);
      const y = height - 0.42 * x * x + 0.16 * width * (Math.sin(angle) - 1);
      return add(center, add(scale(across, x * tip), scale(up, y * tip)));
    });
  });
  addSurface(mesh, rows, nail, false, true);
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
      [-0.65, -0.17, 0.75],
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
    [0.15, 0, 0.98],
    visuals,
    0.7,
    skin,
    nail,
  );

  addBodySurface(
    mesh,
    [
      { at: [10.5, -38, BACK - 5], width: 6.6, depth: 4.2 },
      { at: [9, -29, BACK - 4.6], width: 10, depth: 4.8 },
      { at: [5, -15, BACK - 4.3], width: 13, depth: 4.8 },
      { at: [1, -2, BACK - 4], width: 11, depth: 4 },
      { at: [-1, 4, BACK - 3.5], width: 7, depth: 3.1 },
    ],
    skin,
  );
  ball(mesh, [13, -27, BACK - 3.8], [5.8, 8.5, 4.3], skin);

  const wrist: Vec3 = [10.5, -37, -9];
  const forearm: Vec3 = [22, -75, 10];
  const elbow: Vec3 = [40, -135, 44];
  cone(mesh, wrist, forearm, 6.6, 8.7, skin);
  ball(mesh, add(wrist, [4.9, -4, 1]), [2.8, 3.2, 2.8], skin);
  addCuff(mesh, mix(wrist, forearm, 0.41), mix(wrist, forearm, 0.63), 10.4, {
    color: visuals.cuff,
    material: MATERIAL.fabric,
    extra: [2, 0],
  });
  const cloth: Paint = {
    color: visuals.sleeve,
    material: MATERIAL.fabric,
    extra: [2, 0],
  };
  addBodySurface(
    mesh,
    [
      { at: mix(wrist, forearm, 0.59), width: 10.6, depth: 10.6 },
      { at: mix(wrist, forearm, 0.85), width: 12.5, depth: 11.8 },
      { at: mix(forearm, elbow, 0.24), width: 14.5, depth: 13 },
      { at: mix(forearm, elbow, 0.65), width: 16.5, depth: 15 },
      { at: elbow, width: 16, depth: 16 },
    ],
    cloth,
    [1, 0, 0],
    0.55,
  );
}
