import {
  BED,
  CAMERA_POLE,
  CLOCK,
  COFFEE_TABLE,
  COUCH,
  DOOR,
  EAVE,
  HALF_DEPTH,
  HALF_WIDTH,
  RIDGE,
  STOVE,
  STOVE_YAW,
  TALLY,
  TV_CABINET,
  TV_SCREEN,
  TV_STAND,
  WALL_THICKNESS,
  WINDOW,
  WINDOW_TABLE,
  placeIn,
  tvPoseAt,
} from "./layout";
import {
  clamp,
  lerp,
  mix,
  multiply,
  radians,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  smoothstep,
  translation,
  type Mat4,
  type Vec3,
} from "./math";
import {
  addBox,
  addCushion,
  addDrum,
  addEllipsoid,
  addPillow,
  addQuad,
  addSurface,
  addTriangle,
  addTube,
  withTransform,
  type Mesh,
  type Paint,
} from "./mesh";
import { MATERIAL } from "./shaders";

/* The cabin studio and what is in it, built from boxes, drums, ellipsoids,
   and flat faces. buildHut makes everything that stays as it is; buildProps
   makes the things that shift, wilt, tilt, or accumulate as scrolling goes
   on. Surface textures and decay live in shaders.ts. */

const W = HALF_WIDTH;
const D = HALF_DEPTH;
const WHITE: Vec3 = [1, 1, 1];

function wood(color: Vec3): Paint {
  return { color, material: MATERIAL.wood };
}

function plain(color: Vec3): Paint {
  return { color, material: MATERIAL.plain };
}

/** Its own colour, for something thin that lies flat on something else. */
function mark(color: Vec3): Paint {
  return { color, material: MATERIAL.mark };
}

/** Its own colour, with the dust that settles on it. */
function dusty(color: Vec3): Paint {
  return { color, material: MATERIAL.dusty };
}

/** Wide-wale ribbed corduroy upholstery. */
function corduroy(color: Vec3): Paint {
  return { color, material: MATERIAL.fabric, extra: [0, 0] };
}

/** Chunky woollen knit / herringbone blanket weave. */
function knit(color: Vec3): Paint {
  return { color, material: MATERIAL.fabric, extra: [1, 0] };
}

/** Slubbed woven linen cloth (curtains, pillows, hanging jacket). */
function linen(color: Vec3): Paint {
  return { color, material: MATERIAL.fabric, extra: [2, 0] };
}

/** Patchwork diamond-stitched cabin quilt. */
const QUILT: Paint = { color: WHITE, material: MATERIAL.quilt };

/** Kiln-fired running-bond brick masonry. */
const BRICK: Paint = { color: WHITE, material: MATERIAL.brick };

/** Slate/terracotta hearth tile (0) or glazed cream/sage backsplash (1). */
function tile(kind: 0 | 1): Paint {
  return { color: WHITE, material: MATERIAL.tile, extra: [kind, 0] };
}

/** Matte hammered cast iron / dark forged steel. */
function iron(color: Vec3): Paint {
  return { color, material: MATERIAL.metal, extra: [0, 0] };
}

/** Warm burnished brass, bronze, or copper. */
function brass(color: Vec3): Paint {
  return { color, material: MATERIAL.metal, extra: [1, 0] };
}

/** Glossy enamelled metal (pendant lamp shade, coffee tin). */
function enamel(color: Vec3): Paint {
  return { color, material: MATERIAL.metal, extra: [2, 0] };
}

const BEAM = wood([0.44, 0.3, 0.19]);
const TRIM = wood([0.84, 0.79, 0.7]);
const WALNUT = wood([0.46, 0.29, 0.17]);
const OAK = wood([0.68, 0.48, 0.29]);
const DARK_IRON = iron([0.16, 0.16, 0.17]);
const AGED_BRASS = brass([0.82, 0.65, 0.31]);
const COPPER = brass([0.84, 0.45, 0.24]);

/** Left-wall brick chimney breast span along z. */
const CHIMNEY_Z0 = -605;
const CHIMNEY_Z1 = -355;

/** Where the ceramic planter pot stands on the angled window desk (world space). */
const POT_LOCAL: Vec3 = [44, WINDOW_TABLE.height, 10];
const POT: Vec3 = [
  WINDOW_TABLE.at[0] +
    POT_LOCAL[0] * Math.cos(WINDOW_TABLE.yaw) +
    POT_LOCAL[2] * Math.sin(WINDOW_TABLE.yaw),
  POT_LOCAL[1],
  WINDOW_TABLE.at[2] -
    POT_LOCAL[0] * Math.sin(WINDOW_TABLE.yaw) +
    POT_LOCAL[2] * Math.cos(WINDOW_TABLE.yaw),
];
const LEAVES = 11;

/** A nail in the left wall above the bed, which the framed painting hangs from. */
const NAIL: Vec3 = [-W, 710, 240];

/** The door's hinges on the right wall. */
const HINGE: Vec3 = [W - 2, 0, DOOR.z1];

/** The front-wall shelf above your phone. */
const SHELF_X0 = -210;
const SHELF_X1 = 150;
const SHELF = 534;
const SHELF_DEPTH = 94;
/** The candle that is lit on the shelf late in the run. */
const CANDLE: Vec3 = [-150, SHELF, -D + 50];

export function candleFlame(remaining: number): Vec3 {
  return [CANDLE[0], CANDLE[1] + 15 + 41 * remaining, CANDLE[2]];
}
/** The brass scale on the side table right of the TV: its foot. */
const SCALE_AT: Vec3 = [815, 188, -765];
/** How far the scale's beam tips at a full lean. Big enough that a small
    lean shows, small enough that a swing past full keeps the pans clear of
    the base. */
const SCALE_TILT_DEG = 16;
/** The side test's colours: flyers someone paid for, and propaganda. */
const AD_PAPER: Vec3 = [0.93, 0.88, 0.74];
const RED_PAPER: Vec3 = [0.86, 0.12, 0.16];

/** Organic landing spots for flyers pushed in under the right-hand door
    (z = -470..-120): [x, z, yawDeg]. The earliest flyers skid slightly
    further inward so bright paper peeks into the lower-right of your view. */
const LEAFLET_SPOTS: readonly (readonly [number, number, number])[] = [
  [380, -370, -26],
  [475, -425, 34],
  [435, -265, 16],
  [575, -345, -44],
  [665, -285, 22],
  [760, -225, -18],
  [625, -205, 52],
  [735, -340, -32],
  [535, -235, -12],
  [805, -310, 39],
  [715, -165, -48],
  [485, -330, 58],
];
/** The most leaflets that lie on the floor (two layers at most). */
const LEAFLETS_MOST = LEAFLET_SPOTS.length * 2;

/** A number from 0 to 1 that is always the same for the same `seed`. */
function random(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A piece of wall: 0 is the one in front of you, then right, back, left.
    It runs from `u0` to `u1` along the wall and from `y0` up to `y1`. */
function wallPanel(
  mesh: Mesh,
  id: number,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  behind = 0,
): void {
  const paint: Paint = {
    color: WHITE,
    material: MATERIAL.wall,
    extra: [id, 0],
  };
  const at = (u: number, y: number): Vec3 => {
    if (id === 0) return [u, y, -D - behind];
    if (id === 1) return [W, y, u];
    if (id === 2) return [u, y, D];
    return [-W, y, u];
  };
  addQuad(mesh, at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1), paint);
}

/** A cobweb across a corner: from `corner` along two edges.
    `seed` varies its spokes and sag; `startAt`..`fullAt` stagger its growth
    across `uDecay`. */
function web(
  mesh: Mesh,
  corner: Vec3,
  along: Vec3,
  down: Vec3,
  seed: number,
  startAt = 0.18,
  fullAt = 0.82,
): void {
  const b: Vec3 = [
    corner[0] + along[0],
    corner[1] + along[1],
    corner[2] + along[2],
  ];
  const d: Vec3 = [
    corner[0] + down[0],
    corner[1] + down[1],
    corner[2] + down[2],
  ];
  const c: Vec3 = [b[0] + down[0], b[1] + down[1], b[2] + down[2]];
  addQuad(
    mesh,
    corner,
    b,
    c,
    d,
    { color: [seed, startAt, fullAt], material: MATERIAL.web },
    true,
  );
}

/** A gently splayed mid-century tapered furniture leg from floor up to `height`,
    with an optional aligned brass ferrule cap at the foot. */
function splayedLeg(
  mesh: Mesh,
  topX: number,
  topZ: number,
  height: number,
  leanX: number,
  leanZ: number,
  rBottom: number,
  rTop: number,
  paint: Paint,
  ferruleHeight = 0,
  ferrulePaint?: Paint,
  sides = 10,
): void {
  withTransform(
    mesh,
    multiply(
      translation([topX, height, topZ]),
      multiply(rotationZ(leanX), rotationX(leanZ)),
    ),
    () => {
      if (ferruleHeight > 0 && ferrulePaint !== undefined) {
        const split = ferruleHeight / height;
        const rMid = lerp(rBottom, rTop, split);
        addDrum(
          mesh,
          [0, -height, 0],
          ferruleHeight,
          rBottom + 0.4,
          rMid + 0.5,
          ferrulePaint,
          ferrulePaint,
          sides,
        );
        addDrum(
          mesh,
          [0, -height + ferruleHeight, 0],
          height - ferruleHeight,
          rMid,
          rTop,
          paint,
          paint,
          sides,
        );
      } else {
        addDrum(
          mesh,
          [0, -height, 0],
          height,
          rBottom,
          rTop,
          paint,
          paint,
          sides,
        );
      }
    },
  );
}

/** The burgundy-red corduroy couch you sit on, built the same on both sides
    of its middle (x = 0, where you sit): splayed walnut legs with brass
    ferrules, two big seat cushions with a button-tufted back cushion over
    each, bolster armrests, a pillow in each back corner, and a chunky knit
    throw over the left arm. */
function buildCouch(mesh: Mesh): void {
  const couchRed = corduroy([0.74, 0.16, 0.16]);
  const couchTop = corduroy([0.82, 0.21, 0.18]);
  const couchDark = corduroy([0.52, 0.11, 0.11]);
  const couchPiping = corduroy([0.42, 0.08, 0.09]);
  const couchWood = wood([0.36, 0.23, 0.14]);
  const tuftButton = wood([0.26, 0.08, 0.09]);
  const pillowGold = linen([0.89, 0.65, 0.21]);
  const pillowGoldWelt = linen([0.66, 0.46, 0.14]);
  const pillowTeal = linen([0.2, 0.44, 0.48]);
  const pillowTealWelt = linen([0.13, 0.3, 0.34]);
  const blanketCream = knit([0.91, 0.85, 0.74]);
  const blanketStripe = knit([0.2, 0.32, 0.48]);

  // Half the length of the couch, arm to arm, and how wide each arm is.
  const end = 323;
  const armWidth = 68;
  // The inside face of the arms: the seats and back cushions fill between.
  const inner = end - armWidth;
  // Two big, equal seat cushions, a hair apart, meeting under you.
  const seats = [
    [-inner + 2, -2],
    [2, inner - 2],
  ] as const;
  const seatBottom = 126;
  const seatTop = 214;
  const seatFront = -178;
  const seatBack = 108;
  const seatCrown = 7;
  // The back cushions recline this far, in radians, from where they stand.
  const recline = 0.1;
  const backZ = 100;
  const backDepth = 58;

  withTransform(
    mesh,
    multiply(translation(COUCH.at), rotationY(COUCH.yaw)),
    () => {
      // Walnut plinth, a dark shadow reveal, and the upholstered base on top.
      addBox(mesh, [-end, 46, -168], [end, 62, 182], couchWood);
      addBox(mesh, [-end + 4, 62, -165], [end - 4, 67, 179], couchPiping);
      addBox(mesh, [-end + 2, 67, -166], [end - 2, 128, 180], couchDark);

      // Four tapered walnut legs, splayed out to the corners.
      for (const side of [-1, 1]) {
        for (const [lz, sz] of [
          [-146, -0.08],
          [158, 0.08],
        ] as const) {
          splayedLeg(
            mesh,
            side * (end - 18),
            lz,
            48,
            side * -0.08,
            sz,
            7.5,
            13,
            couchWood,
            13,
            AGED_BRASS,
            12,
          );
        }
      }

      for (const [x0, x1] of seats) {
        addCushion(
          mesh,
          [x0, seatBottom, seatFront],
          [x1, seatTop, seatBack],
          { bevel: 14, crownY: seatCrown, steps: [10, 3, 6] },
          couchTop,
        );
      }

      // Backrest shell with a rounded crest rail along the top.
      addBox(mesh, [-end + 2, 128, 118], [end - 2, 404, 188], couchDark);
      withTransform(
        mesh,
        multiply(translation([-end + 2, 404, 153]), rotationZ(-Math.PI / 2)),
        () =>
          addDrum(
            mesh,
            [0, 0, 0],
            2 * (end - 2),
            35,
            35,
            couchDark,
            couchPiping,
            12,
          ),
      );

      // A reclined back cushion over each seat, with button tufts.
      for (const [x0, x1] of seats) {
        withTransform(
          mesh,
          multiply(
            translation([(x0 + x1) / 2, seatTop - 8, backZ]),
            rotationX(recline),
          ),
          () => {
            const half = (x1 - x0) / 2;
            const tufts: readonly (readonly [number, number])[] = [
              [-0.55, 0.04],
              [0, 0.04],
              [0.55, 0.04],
            ];
            addCushion(
              mesh,
              [-half, 0, -backDepth / 2],
              [half, 196, backDepth / 2],
              { bevel: 15, crownFront: 9, tufts, steps: [12, 6, 3] },
              couchRed,
            );
            for (const [tx, ty] of tufts) {
              addEllipsoid(
                mesh,
                [tx * half, 98 + ty * 98, -backDepth / 2 + 5],
                [6.5, 6.5, 4],
                tuftButton,
                10,
                3,
              );
            }
          },
        );
      }

      // Padded arms with a bolster roll on top, a piped front cap, and a
      // walnut strip down the front.
      const armRadius = armWidth / 2 + 1;
      const armFront = -180;
      const armBack = 178;
      for (const side of [-1, 1]) {
        const acx = side * (end - armWidth / 2);
        addCushion(
          mesh,
          [acx - armWidth / 2, 126, armFront],
          [acx + armWidth / 2, 290, armBack],
          { bevel: 8, steps: [4, 4, 5] },
          couchRed,
        );
        withTransform(
          mesh,
          multiply(translation([acx, 288, armFront]), rotationX(Math.PI / 2)),
          () => {
            addDrum(
              mesh,
              [0, 0, 0],
              armBack - armFront,
              armRadius,
              armRadius,
              couchTop,
              couchDark,
              14,
            );
            addDrum(
              mesh,
              [0, -2, 0],
              3,
              armRadius - 5,
              armRadius - 5,
              couchPiping,
              couchDark,
              14,
            );
          },
        );
        addBox(
          mesh,
          [acx - 7, 146, armFront - 2],
          [acx + 7, 250, armFront + 2],
          couchWood,
        );
      }

      // A pillow in each back corner: sat on the seat, turned across the
      // corner, its back against both the arm and the back cushion.
      for (const [side, paint, welt] of [
        [-1, pillowTeal, pillowTealWelt],
        [1, pillowGold, pillowGoldWelt],
      ] as const) {
        withTransform(
          mesh,
          multiply(
            translation([side * (inner - 49), seatTop + 42, 28]),
            multiply(
              rotationY(side * radians(40)),
              multiply(rotationZ(side * radians(-6)), rotationX(radians(10))),
            ),
          ),
          () => addPillow(mesh, 100, 100, 48, paint, welt),
        );
      }

      // A chunky cream-and-indigo knit throw over the front of the left arm:
      // hanging down outside, then down the inside of the arm and folded out
      // flat on top of the left seat cushion, with fringe at both ends.
      const drapeRows = 12;
      const drapeCols = 22;
      const armCx = -(end - armWidth / 2);
      const armCy = 288;
      const armR = 37;
      // How far the throw lies out over the seat, and how high above it.
      const throwReach = 52;
      const throwGap = 4;
      // The top of the left seat cushion at (x, z), crown included, so the
      // throw lies on it and never sinks in.
      const [leftX0, leftX1] = seats[0];
      const seatHalfX = (leftX1 - leftX0) / 2;
      const seatHalfZ = (seatBack - seatFront) / 2;
      const seatSurface = (x: number, z: number): number => {
        const nx = (x - (leftX0 + leftX1) / 2) / seatHalfX;
        const nz = (z - (seatFront + seatBack) / 2) / seatHalfZ;
        const dome = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
        return seatTop + seatCrown * dome;
      };
      const couchThrowPoint = (u: number, v: number, lift = 0): Vec3 => {
        // u runs across the arm, outside to inside; v from back to front,
        // clear of the corner pillow.
        const z = lerp(-28, -160, v) + Math.sin(u * Math.PI) * 5;
        const ripple =
          Math.sin(v * Math.PI * 3.5 + u * 2.2) * 3.2 +
          Math.sin(v * Math.PI * 7.0) * 1.1;
        // Where the inside of the bolster roll ends and the throw drops.
        const insideX =
          armCx + armR + 2.5 + Math.sin(v * Math.PI * 2.5) * 1.2 + lift;
        const foldY = seatSurface(insideX, z) + throwGap;
        let x: number;
        let y: number;
        if (u < 0.3) {
          // Hanging down the outside of the arm.
          const t = u / 0.3;
          const flare = (1 - t) * (1 - t);
          x = armCx - armR - 4 - flare * 5 - ripple * flare - lift;
          y = lerp(164 + Math.sin(v * Math.PI * 3) * 6, armCy, t);
        } else if (u <= 0.6) {
          // Over the bolster roll.
          const t = (u - 0.3) / 0.3;
          const angle = lerp(Math.PI, 0, t);
          const r = armR + 2.5 + lift + Math.sin(v * Math.PI * 2.5) * 1.2;
          x = armCx + Math.cos(angle) * r;
          y = armCy + Math.sin(angle) * r;
        } else if (u <= 0.72) {
          // Straight down the inside of the arm to the seat.
          const t = (u - 0.6) / 0.12;
          x = insideX;
          y = lerp(armCy, foldY, t);
        } else {
          // Folded out flat over the seat, riding on its crown.
          const t = (u - 0.72) / 0.28;
          x = insideX + t * throwReach;
          y =
            seatSurface(x, z) +
            throwGap +
            lift +
            (1 + Math.sin(v * Math.PI * 3.2 + t * 2)) * 1.5 * t;
        }
        return [x, y, z];
      };

      const throwGrid: Vec3[][] = [];
      for (let r = 0; r <= drapeRows; r++) {
        const v = r / drapeRows;
        const row: Vec3[] = [];
        for (let c = 0; c <= drapeCols; c++) {
          row.push(couchThrowPoint(c / drapeCols, v, 0));
        }
        throwGrid.push(row);
      }
      addSurface(mesh, throwGrid, blanketCream);

      // Two woven indigo knit accent stripes hugging the exact throw contour.
      for (const [v0, v1] of [
        [0.16, 0.27],
        [0.73, 0.84],
      ] as const) {
        const stripeGrid: Vec3[][] = [];
        for (let r = 0; r <= 2; r++) {
          const v = lerp(v0, v1, r / 2);
          const row: Vec3[] = [];
          for (let c = 0; c <= drapeCols; c++) {
            row.push(couchThrowPoint(c / drapeCols, v, 1.8));
          }
          stripeGrid.push(row);
        }
        addSurface(mesh, stripeGrid, blanketStripe);
      }

      // Knotted cream wool fringe at both ends: hanging down from the outside
      // end, and lying out flat along the seat from the inside end.
      for (let t = 0; t < 7; t++) {
        const v = lerp(0.06, 0.94, t / 6);
        const hanging = couchThrowPoint(0, v, 0);
        addDrum(
          mesh,
          [hanging[0], hanging[1] - 14, hanging[2]],
          15,
          2.2,
          1.6,
          blanketCream,
          blanketCream,
          6,
        );
        const lying = couchThrowPoint(1, v, 0);
        withTransform(
          mesh,
          multiply(
            translation([lying[0] - 1, lying[1], lying[2]]),
            rotationZ(-Math.PI / 2),
          ),
          () =>
            addDrum(
              mesh,
              [0, 0, 0],
              15,
              2.2,
              1.6,
              blanketCream,
              blanketCream,
              6,
            ),
        );
      }
    },
  );
}

/** The timber cabin bed in the back-left sleeping nook, with turned walnut
    posts, panelled oak headboard, built-in alcove shelf, plush tufted mattress,
    crisp rolled top sheet cuff, sculpted heirloom Nordic duvet with seamless
    UVs, draped chunky sage knit throw, plump piped pillows, bedside runner,
    nightstand, and arched brass reading lamp. */
function buildBedAndSleepingNook(mesh: Mesh): void {
  const { x0, x1, z0, z1, mattressTop } = BED;
  const cx = (x0 + x1) / 2;
  const frameDark = wood([0.38, 0.24, 0.14]);
  const frameWarm = WALNUT;
  const sheetCream = linen([0.96, 0.93, 0.87]);
  const sheetTrimSage = linen([0.46, 0.62, 0.51]);
  const sheetTrimTerra = linen([0.82, 0.41, 0.29]);
  const mattressSide = linen([0.9, 0.86, 0.79]);
  const mattressWelt = linen([0.78, 0.73, 0.65]);
  const pillowLinen = linen([0.96, 0.93, 0.87]);
  const pillowSagePiping = linen([0.48, 0.62, 0.52]);
  const pillowRust = linen([0.81, 0.36, 0.24]);
  const pillowRustPiping = linen([0.58, 0.23, 0.16]);
  const pillowOchre = linen([0.88, 0.68, 0.27]);
  const pillowOchrePiping = linen([0.65, 0.47, 0.16]);
  const sageThrow = knit([0.39, 0.56, 0.44]);
  const throwStripe = knit([0.9, 0.84, 0.72]);

  // Four crafted walnut corner posts with turned upper necks & brass finials.
  const posts: readonly (readonly [number, number, number])[] = [
    [x0 + 16, z0 + 16, 296],
    [x1 - 16, z0 + 16, 296],
    [x0 + 16, z1 - 16, 438],
    [x1 - 16, z1 - 16, 438],
  ];
  for (const [px, pz, h] of posts) {
    // Sturdy square lower post & decorative collar block.
    addBox(mesh, [px - 15, 0, pz - 15], [px + 15, h - 42, pz + 15], frameDark);
    addBox(
      mesh,
      [px - 17, h - 44, pz - 17],
      [px + 17, h - 32, pz + 17],
      frameWarm,
    );
    // Turned tapered walnut neck + stepped brass collar + smooth brass ball finial.
    addDrum(mesh, [px, h - 32, pz], 32, 13, 10, frameDark, frameDark, 12);
    addDrum(mesh, [px, h, pz], 11, 10, 14, AGED_BRASS, AGED_BRASS, 12);
    addEllipsoid(mesh, [px, h + 19, pz], [13.5, 13.5, 13.5], AGED_BRASS, 12, 4);
  }

  // Moulded side timber rails with subtle lower apron trim.
  addBox(mesh, [x0 + 6, 74, z0 + 28], [x0 + 24, 148, z1 - 28], frameWarm);
  addBox(mesh, [x1 - 24, 74, z0 + 28], [x1 - 6, 148, z1 - 28], frameWarm);
  addBox(mesh, [x1 - 26, 70, z0 + 28], [x1 - 4, 82, z1 - 28], frameDark);

  // Crafted slatted footboard with stepped walnut cap rail & turned spindles.
  addBox(mesh, [x0 + 28, 76, z0 + 6], [x1 - 28, 146, z0 + 24], frameWarm);
  addBox(mesh, [x0 + 24, 244, z0 + 4], [x1 - 24, 266, z0 + 26], frameDark);
  addBox(mesh, [x0 + 20, 266, z0 + 2], [x1 - 20, 275, z0 + 28], frameWarm);
  for (let s = 0; s < 5; s++) {
    const sx = lerp(x0 + 68, x1 - 68, s / 4);
    addDrum(mesh, [sx, 146, z0 + 15], 98, 7.5, 7.5, frameWarm, frameWarm, 10);
    addEllipsoid(mesh, [sx, 195, z0 + 15], [11, 14, 11], frameDark, 10, 3);
  }

  // Architectural panelled walnut headboard with recessed framed oak panels & cornice.
  addBox(mesh, [x0 + 28, 80, z1 - 24], [x1 - 28, 412, z1 - 6], frameWarm);
  addBox(mesh, [x0 + 20, 408, z1 - 30], [x1 - 20, 424, z1], frameDark);
  addBox(mesh, [x0 + 16, 424, z1 - 33], [x1 - 16, 434, z1 + 2], frameWarm);
  for (const [px0, px1] of [
    [x0 + 48, cx - 14],
    [cx + 14, x1 - 48],
  ] as const) {
    addBox(mesh, [px0 - 5, 228, z1 - 27], [px1 + 5, 390, z1 - 23], frameDark);
    addBox(mesh, [px0, 234, z1 - 29], [px1, 384, z1 - 23], OAK);
  }

  // Built-in back-wall headboard shelf filling the alcove behind the bed.
  addBox(mesh, [-W + 6, 0, z1], [x1 + 6, 304, D - 4], frameDark);
  addBox(mesh, [-W + 4, 304, z1 - 4], [x1 + 10, 320, D - 2], OAK);
  // Bedtime books, brass pillar candle holder with wax candle, and leaning frame.
  for (const [bx, w, h, col] of [
    [x0 + 42, 20, 74, [0.22, 0.36, 0.5] as Vec3],
    [x0 + 65, 16, 64, [0.76, 0.28, 0.2] as Vec3],
    [x0 + 84, 22, 82, [0.85, 0.68, 0.28] as Vec3],
  ] as const) {
    addBox(mesh, [bx, 320, z1 + 14], [bx + w, 320 + h, z1 + 74], dusty(col));
  }
  addDrum(
    mesh,
    [cx + 42, 320, z1 + 42],
    14,
    20,
    17,
    AGED_BRASS,
    AGED_BRASS,
    12,
  );
  addDrum(
    mesh,
    [cx + 42, 334, z1 + 42],
    42,
    13,
    12,
    dusty([0.96, 0.92, 0.8]),
    dusty([0.98, 0.95, 0.86]),
    12,
  );
  addDrum(mesh, [cx + 42, 376, z1 + 42], 6, 1.5, 1, DARK_IRON, DARK_IRON, 6);
  withTransform(
    mesh,
    multiply(translation([x1 - 68, 320, z1 + 48]), rotationY(radians(-14))),
    () => {
      addBox(mesh, [-28, 0, -6], [28, 72, 6], frameDark);
      addBox(mesh, [-21, 9, -7], [21, 63, -5], dusty([0.84, 0.78, 0.66]));
    },
  );

  // Plush bevelled mattress sitting cleanly inside the walnut bed frame rails.
  addCushion(
    mesh,
    [x0 + 24, 134, z0 + 28],
    [x1 - 24, mattressTop, z1 - 29],
    { bevel: 14, crownY: 4, steps: [6, 3, 8] },
    mattressSide,
  );
  // Crisp fitted cream sheet covering the upper bed & peeking neatly by the head.
  addCushion(
    mesh,
    [x0 + 22, mattressTop - 42, 474],
    [x1 - 21, mattressTop + 5, z1 - 29],
    { bevel: 10, crownY: 3, steps: [6, 2, 5] },
    sheetCream,
  );
  // Subtle mattress side piping welt visible near the head of the bed.
  addTube(
    mesh,
    [
      [x1 - 23, 150, 480],
      [x1 - 23, 150, z1 - 34],
    ],
    [2.5, 2.5],
    mattressWelt,
    6,
  );

  // Sculpted heirloom Nordic cabin duvet: a single continuous draped surface
  // with organic pillowy loft, gentle lived-in folds, smooth rounded overhang
  // hanging cleanly OUTSIDE the right wooden rail, and tucked behind the
  // slatted footboard with zero clipping and seamless continuous UVs.
  const duvetZHead = 490;
  const duvetZFoot = z0 + 34;
  const duvetRows = 20;
  const duvetCols = 22;

  const duvetPoint = (u: number, v: number, extraLift = 0): Vec3 => {
    // v runs 0 (head edge) -> 1 (foot edge).
    const z = lerp(duvetZHead, duvetZFoot, v);
    // Keep the right-side overhang cleanly outside the right rail, gently
    // tucking inward only in the last few units beside the foot corner post.
    const footClear = smoothstep(1.0, 0.94, v);
    const shoulderX = lerp(x1 - 22, x1 - 14, footClear);
    const shoulderR = lerp(12, 20, footClear) + extraLift;
    const drapeX = shoulderX + shoulderR;
    const foldWave =
      Math.sin(v * Math.PI * 3.0 + u * 3.2) * 3.4 +
      Math.sin(u * Math.PI * 2.4 - v * 2.6) * 2.6;
    const pleat =
      Math.sin(v * Math.PI * 6.5 + 0.6) * 3.8 +
      Math.sin(v * Math.PI * 11.0) * 1.2;

    let x: number;
    let y: number;
    if (u < 0.06) {
      // Soft left-side tuck inside the left rail (never touches wall or rail).
      const t = u / 0.06;
      x = lerp(x0 + 22, x0 + 34, t);
      y = lerp(182, mattressTop + 11, Math.sin((t * Math.PI) / 2)) + extraLift;
    } else if (u <= 0.74) {
      // Plush pillowy bed top with gentle organic billows and domed loft.
      const t = (u - 0.06) / 0.68;
      x = lerp(x0 + 34, shoulderX, t);
      const env = Math.sin(t * Math.PI);
      const footTaper = lerp(1, 0.55, smoothstep(0.84, 1, v));
      y = mattressTop + 11 + env * (9.5 + foldWave) * footTaper + extraLift;
    } else if (u <= 0.84) {
      // Smooth rounded blanket shoulder curving cleanly outside the right rail.
      const t = (u - 0.74) / 0.1;
      const angle = lerp(Math.PI / 2, 0, t);
      x = shoulderX + Math.cos(angle) * shoulderR;
      y = mattressTop - 5 + Math.sin(angle) * (16 + extraLift);
    } else {
      // Draped living-room overhang skirt hanging gracefully outside x1 - 6 rail.
      const t = (u - 0.84) / 0.16;
      const hemY = lerp(156, 114, footClear) + Math.sin(v * Math.PI * 5.0) * 4;
      x = drapeX + t * (4 + pleat * footClear);
      y = lerp(mattressTop - 5, hemY, t);
    }
    return [x, y, z];
  };

  const duvetGrid: Vec3[][] = [];
  for (let r = 0; r <= duvetRows; r++) {
    const v = r / duvetRows;
    const row: Vec3[] = [];
    for (let c = 0; c <= duvetCols; c++) {
      row.push(duvetPoint(c / duvetCols, v, 0));
    }
    duvetGrid.push(row);
  }
  addSurface(mesh, duvetGrid, QUILT, true);

  // Neatly folded turned-back cream top sheet cuff rolling over the duvet's
  // top edge, with delicate sage & terracotta woven embroidery trim.
  const cuffRows = 8;
  const cuffCols = 22;
  const cuffPoint = (u: number, t: number, lift = 0): Vec3 => {
    // t in [0, 1]: rolls from tucked under pillows (z = 506) up over the duvet
    // fold crest (z = 490) and lies neatly down onto the duvet to z = 434.
    const z = lerp(506, 434, t);
    const vOnDuvet = clamp((duvetZHead - z) / (duvetZHead - duvetZFoot), 0, 1);
    const base = duvetPoint(u, vOnDuvet, 3.5 + lift);
    const roll = Math.sin(t * Math.PI) * 5.5;
    const backTuck = (1 - smoothstep(0, 0.25, t)) * -8;
    const isSide = smoothstep(0.76, 0.86, u);
    return [
      base[0] + isSide * (2.5 + lift * 0.5),
      base[1] + (1 - isSide) * (roll + backTuck),
      z + Math.sin(u * Math.PI * 2.5) * 3,
    ];
  };

  const cuffGrid: Vec3[][] = [];
  for (let r = 0; r <= cuffRows; r++) {
    const t = r / cuffRows;
    const row: Vec3[] = [];
    for (let c = 0; c <= cuffCols; c++) {
      row.push(cuffPoint(c / cuffCols, t, 0));
    }
    cuffGrid.push(row);
  }
  addSurface(mesh, cuffGrid, sheetCream);

  // Woven sage & terracotta decorative hem stripes along the turned-down cuff.
  for (const [t0, t1, trimPaint] of [
    [0.74, 0.82, sheetTrimSage],
    [0.85, 0.91, sheetTrimTerra],
  ] as const) {
    const band: Vec3[][] = [];
    for (let r = 0; r <= 2; r++) {
      const t = lerp(t0, t1, r / 2);
      const row: Vec3[] = [];
      for (let c = 0; c <= cuffCols; c++) {
        row.push(cuffPoint(c / cuffCols, t, 1.4));
      }
      band.push(row);
    }
    addSurface(mesh, band, trimPaint);
  }

  // Folded chunky sage-green knit throw draped slightly askew across the foot
  // of the bed, hugging the exact duvet contour & hanging outside the drape.
  const bedThrowRows = 10;
  const bedThrowCols = 22;
  const bedThrowPoint = (u: number, w: number, lift = 0): Vec3 => {
    // w in [0, 1] spans across the throw's width (~135 units) near the foot.
    const skew = (u - 0.5) * 26;
    const z = lerp(z0 + 196, z0 + 62, w) + skew;
    const vOnDuvet = clamp((duvetZHead - z) / (duvetZHead - duvetZFoot), 0, 1);
    const p = duvetPoint(u, vOnDuvet, 6.5 + lift);
    // Soft raised knit pillowing in the middle of the folded throw strip.
    const thickness = Math.sin(w * Math.PI) * 5.5;
    const isSide = smoothstep(0.76, 0.86, u);
    const hemDrop = smoothstep(0.84, 1, u) * 14;
    return [
      p[0] + isSide * (2.5 + thickness * 0.35),
      p[1] + (1 - isSide) * thickness - hemDrop,
      z,
    ];
  };

  const bedThrowGrid: Vec3[][] = [];
  for (let r = 0; r <= bedThrowRows; r++) {
    const w = r / bedThrowRows;
    const row: Vec3[] = [];
    for (let c = 0; c <= bedThrowCols; c++) {
      row.push(bedThrowPoint(c / bedThrowCols, w, 0));
    }
    bedThrowGrid.push(row);
  }
  addSurface(mesh, bedThrowGrid, sageThrow);

  // Cream woven stripes following the folded sage throw across the bed.
  for (const [w0, w1] of [
    [0.14, 0.24],
    [0.76, 0.86],
  ] as const) {
    const stripe: Vec3[][] = [];
    for (let r = 0; r <= 2; r++) {
      const w = lerp(w0, w1, r / 2);
      const row: Vec3[] = [];
      for (let c = 0; c <= bedThrowCols; c++) {
        row.push(bedThrowPoint(c / bedThrowCols, w, 1.8));
      }
      stripe.push(row);
    }
    addSurface(mesh, stripe, throwStripe);
  }
  // Knotted cream fringe tassels hanging along the living-room hem of the throw.
  for (let i = 0; i < 6; i++) {
    const w = lerp(0.08, 0.92, i / 5);
    const p = bedThrowPoint(1, w, 0);
    addDrum(
      mesh,
      [p[0], p[1] - 16, p[2]],
      17,
      2.3,
      1.6,
      throwStripe,
      throwStripe,
      6,
    );
  }

  // Two plump linen sleeping pillows with sage piping, leaning back against
  // the oak headboard panels with their lower edge sunk into the sheet, and
  // two accent cushions leaning back on them in turn. A positive turn about
  // x tips a pillow's top towards the headboard.
  for (const [px, yawDeg] of [
    [cx - 102, 3],
    [cx + 100, -4],
  ] as const) {
    withTransform(
      mesh,
      multiply(
        translation([px, mattressTop + 52, z1 - 64]),
        multiply(rotationY(radians(yawDeg)), rotationX(radians(28))),
      ),
      () => addPillow(mesh, 192, 118, 56, pillowLinen, pillowSagePiping),
    );
  }
  withTransform(
    mesh,
    multiply(
      translation([cx + 62, mattressTop + 41, z1 - 118]),
      multiply(
        rotationY(radians(-10)),
        multiply(rotationX(radians(20)), rotationZ(radians(3))),
      ),
    ),
    () => addPillow(mesh, 126, 90, 44, pillowRust, pillowRustPiping),
  );
  withTransform(
    mesh,
    multiply(
      translation([cx - 70, mattressTop + 42, z1 - 116]),
      multiply(
        rotationY(radians(9)),
        multiply(rotationX(radians(20)), rotationZ(radians(-3))),
      ),
    ),
    () => addPillow(mesh, 102, 92, 40, pillowOchre, pillowOchrePiping),
  );

  // Narrow woven bedside runner rug along the right edge of the bed.
  withTransform(
    mesh,
    multiply(translation([x1 + 74, 1.2, 270]), rotationY(radians(2))),
    () =>
      addQuad(
        mesh,
        [-64, 0, 235],
        [64, 0, 235],
        [64, 0, -235],
        [-64, 0, -235],
        { color: WHITE, material: MATERIAL.rug },
        true,
      ),
  );

  // Round mid-century walnut nightstand tucked between the bed pillows and
  // the back of the couch, holding a ceramic bedside lamp, book, and mug.
  withTransform(
    mesh,
    multiply(translation([-385, 0, 665]), rotationY(radians(14))),
    () => {
      for (let i = 0; i < 3; i++) {
        const a = radians(i * 120 + 25);
        splayedLeg(
          mesh,
          Math.cos(a) * 40,
          Math.sin(a) * 40,
          156,
          -Math.cos(a) * 0.08,
          Math.sin(a) * 0.08,
          6,
          10,
          frameDark,
          12,
          AGED_BRASS,
          10,
        );
      }
      addDrum(mesh, [0, 152, 0], 78, 56, 56, frameWarm, frameWarm, 14);
      addDrum(mesh, [0, 228, 0], 14, 66, 68, OAK, OAK, 14);
      // Small brass drawer pull facing the bed/room.
      addEllipsoid(mesh, [0, 192, -59], [7, 7, 5], AGED_BRASS, 10, 3);

      // Ceramic gourd-base bedside lamp with pleated cream drum shade & brass finial.
      addEllipsoid(
        mesh,
        [-12, 272, 10],
        [21, 30, 21],
        enamel([0.22, 0.48, 0.47]),
        12,
        4,
      );
      addDrum(mesh, [-12, 298, 10], 26, 6, 5, AGED_BRASS, AGED_BRASS, 10);
      addDrum(
        mesh,
        [-12, 314, 10],
        66,
        42,
        30,
        linen([0.95, 0.9, 0.78]),
        linen([0.82, 0.76, 0.64]),
        14,
      );
      addEllipsoid(mesh, [-12, 384, 10], [5, 6, 5], AGED_BRASS, 10, 3);

      // Small bedside paperback & mug with curved handle.
      withTransform(
        mesh,
        multiply(translation([24, 242, -16]), rotationY(radians(-22))),
        () =>
          addBox(mesh, [-24, 0, -18], [24, 11, 18], dusty([0.74, 0.24, 0.19])),
      );
      addDrum(
        mesh,
        [28, 242, 24],
        28,
        12,
        14,
        enamel([0.9, 0.86, 0.76]),
        dusty([0.2, 0.12, 0.08]),
        12,
      );
      addTube(
        mesh,
        [
          [40, 264, 24],
          [49, 260, 24],
          [49, 250, 24],
          [39, 247, 24],
        ],
        [2.2, 2.2, 2.2, 2.2],
        enamel([0.9, 0.86, 0.76]),
        6,
      );
    },
  );

  // Tall burnished-brass floor lamp. Its pole runs straight up through the
  // middle of the shade to a finial on top: from the couch you look up into
  // the shade, so a pole that met it anywhere else looked broken.
  const lampAt: Vec3 = [-365, 0, 780];
  addDrum(mesh, lampAt, 16, 44, 34, DARK_IRON, AGED_BRASS, 14);
  addDrum(
    mesh,
    [lampAt[0], 16, lampAt[2]],
    662,
    6.5,
    5,
    AGED_BRASS,
    AGED_BRASS,
    10,
  );
  addDrum(
    mesh,
    [lampAt[0], 594, lampAt[2]],
    84,
    60,
    34,
    linen([0.94, 0.88, 0.75]),
    linen([0.78, 0.72, 0.6]),
    14,
  );
  addEllipsoid(mesh, [lampAt[0], 684, lampAt[2]], [5, 6, 5], AGED_BRASS, 10, 3);
}

/** The heirloom Scandinavian cast-iron wood stove / heater on its brick
    chimney breast and tiled hearth along the left wall, facing inward toward
    the couch, rug, and bed. */
function buildStove(mesh: Mesh): void {
  const stoveTrim = iron([0.23, 0.23, 0.25]);

  // Full-height running-bond brick chimney breast / heat shield on the left wall.
  addBox(mesh, [-W, 0, CHIMNEY_Z0], [-W + 30, EAVE, CHIMNEY_Z1], BRICK);
  // Stepped brick corbel & dark walnut mantle shelf above the stove.
  addBox(
    mesh,
    [-W + 26, 654, CHIMNEY_Z0 + 6],
    [-W + 46, 672, CHIMNEY_Z1 - 6],
    BRICK,
  );
  addBox(
    mesh,
    [-W + 24, 672, CHIMNEY_Z0 - 4],
    [-W + 104, 696, CHIMNEY_Z1 + 4],
    WALNUT,
  );
  // Mantle objects: brass candlestick, glazed cobalt stoneware jug, small frame.
  addDrum(mesh, [-W + 66, 696, -540], 12, 16, 12, AGED_BRASS, AGED_BRASS, 12);
  addDrum(
    mesh,
    [-W + 66, 708, -540],
    54,
    7,
    7,
    dusty([0.96, 0.93, 0.84]),
    dusty([0.96, 0.93, 0.84]),
    10,
  );
  addDrum(
    mesh,
    [-W + 66, 696, -420],
    46,
    22,
    16,
    enamel([0.2, 0.35, 0.56]),
    enamel([0.2, 0.35, 0.56]),
    12,
  );
  addDrum(
    mesh,
    [-W + 66, 742, -420],
    20,
    12,
    14,
    enamel([0.2, 0.35, 0.56]),
    plain([0.08, 0.1, 0.14]),
    12,
  );
  withTransform(
    mesh,
    multiply(translation([-W + 58, 696, -482]), rotationY(radians(8))),
    () => {
      addBox(mesh, [-6, 0, -28], [6, 68, 28], WALNUT);
      addBox(mesh, [5, 8, -21], [7, 60, 21], dusty([0.9, 0.84, 0.72]));
    },
  );

  // Raised slate-and-terracotta tiled hearth pad with dark curb & brass fender.
  addBox(mesh, [-W + 28, 0, CHIMNEY_Z0], [-685, 22, CHIMNEY_Z1], tile(0));
  addBox(
    mesh,
    [-693, 0, CHIMNEY_Z0 - 4],
    [-681, 24, CHIMNEY_Z1 + 4],
    DARK_IRON,
  );
  addBox(
    mesh,
    [-W + 28, 0, CHIMNEY_Z0 - 4],
    [-681, 24, CHIMNEY_Z0 + 8],
    DARK_IRON,
  );
  addBox(
    mesh,
    [-W + 28, 0, CHIMNEY_Z1 - 8],
    [-681, 24, CHIMNEY_Z1 + 4],
    DARK_IRON,
  );
  // Brass spark-fender rail standing on four turned brass finial posts.
  for (const fz of [CHIMNEY_Z0 + 18, -520, -440, CHIMNEY_Z1 - 18]) {
    addDrum(mesh, [-696, 22, fz], 34, 4.5, 4, AGED_BRASS, AGED_BRASS, 10);
    addEllipsoid(mesh, [-696, 59, fz], [6, 6, 6], AGED_BRASS, 10, 3);
  }
  withTransform(
    mesh,
    multiply(translation([-696, 48, CHIMNEY_Z0 + 16]), rotationX(Math.PI / 2)),
    () =>
      addDrum(
        mesh,
        [0, 0, 0],
        CHIMNEY_Z1 - CHIMNEY_Z0 - 32,
        3.8,
        3.8,
        AGED_BRASS,
        AGED_BRASS,
        10,
      ),
  );

  // Heirloom ribbed Scandinavian cast-iron wood stove standing on the hearth pad.
  withTransform(
    mesh,
    multiply(translation([STOVE[0], 22, STOVE[2]]), rotationY(STOVE_YAW)),
    () => {
      // Four curved cabriole cast-iron feet with broad floor pads.
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        addDrum(
          mesh,
          [sx * 76, 0, sz * 70],
          7,
          12.5,
          10,
          DARK_IRON,
          DARK_IRON,
          10,
        );
        addTube(
          mesh,
          [
            [sx * 76, 5, sz * 70],
            [sx * 74, 18, sz * 68],
            [sx * 67, 34, sz * 62],
            [sx * 69, 50, sz * 64],
          ],
          [9.5, 7.5, 9.5, 13.5],
          DARK_IRON,
          10,
        );
      }

      // Stepped lower hearth apron, protruding curved ash-catch lip, and
      // recessed ash drawer with brass spin-wheel draft regulator.
      addBox(mesh, [-86, 46, -80], [86, 74, 82], DARK_IRON);
      addBox(mesh, [-82, 48, 82], [82, 62, 106], DARK_IRON);
      // Rounded front edge on the ash-catch tray + raised catch rim.
      withTransform(
        mesh,
        multiply(translation([-80, 55, 106]), rotationZ(-Math.PI / 2)),
        () => addDrum(mesh, [0, 0, 0], 160, 7, 7, DARK_IRON, DARK_IRON, 10),
      );
      addBox(mesh, [-78, 62, 100], [78, 67, 108], stoveTrim);
      // Recessed ash-drawer plate + brass rosette draft damper wheel.
      addBox(mesh, [-44, 52, 81], [44, 71, 86], stoveTrim);
      withTransform(
        mesh,
        multiply(translation([-22, 62, 85]), rotationX(Math.PI / 2)),
        () => addDrum(mesh, [0, 0, 0], 5, 8.5, 7.5, AGED_BRASS, AGED_BRASS, 10),
      );
      withTransform(
        mesh,
        multiply(translation([22, 62, 85]), rotationX(Math.PI / 2)),
        () => addDrum(mesh, [0, 0, 0], 5, 8.5, 7.5, AGED_BRASS, AGED_BRASS, 10),
      );
      addEllipsoid(mesh, [0, 62, 89], [6, 5, 5], AGED_BRASS, 10, 3);

      // Main cast-iron firebox chamber + four fluted corner pilasters.
      addBox(mesh, [-78, 74, -72], [78, 290, 76], DARK_IRON);
      for (const [cxp, czp] of [
        [-78, -72],
        [78, -72],
        [-78, 76],
        [78, 76],
      ] as const) {
        addDrum(
          mesh,
          [cxp, 72, czp],
          220,
          10.5,
          10.5,
          stoveTrim,
          stoveTrim,
          10,
        );
        addDrum(mesh, [cxp, 74, czp], 14, 13, 12, DARK_IRON, DARK_IRON, 10);
        addDrum(mesh, [cxp, 276, czp], 14, 12, 13, DARK_IRON, DARK_IRON, 10);
      }

      // Five sculpted vertical radiating convection fins on both sides.
      for (const rz of [-52, -26, 0, 26, 52]) {
        for (const side of [-1, 1] as const) {
          addBox(
            mesh,
            [side < 0 ? -91 : 78, 86, rz - 4.5],
            [side < 0 ? -78 : 91, 278, rz + 4.5],
            stoveTrim,
          );
          addBox(
            mesh,
            [side < 0 ? -87 : 78, 78, rz - 4.5],
            [side < 0 ? -78 : 87, 86, rz + 4.5],
            DARK_IRON,
          );
          addBox(
            mesh,
            [side < 0 ? -87 : 78, 278, rz - 4.5],
            [side < 0 ? -78 : 87, 286, rz + 4.5],
            DARK_IRON,
          );
        }
      }

      // Stepped cast-iron crown cornice, concentric hotplate rings & brass rail.
      addBox(mesh, [-94, 290, -88], [94, 304, 88], DARK_IRON);
      addBox(mesh, [-86, 304, -80], [86, 316, 80], stoveTrim);
      // Two inlaid circular cast-iron hotplate cooking rings on the stove top.
      for (const [hx, hz, hr] of [
        [-34, 14, 34],
        [36, 26, 34],
      ] as const) {
        addDrum(mesh, [hx, 315, hz], 3, hr, hr - 1, DARK_IRON, stoveTrim, 16);
        addDrum(
          mesh,
          [hx, 317, hz],
          2,
          hr * 0.58,
          hr * 0.54,
          stoveTrim,
          DARK_IRON,
          14,
        );
      }
      // Subtle burnished brass warming gallery rail along the rear & side crown.
      addTube(
        mesh,
        [
          [-84, 326, 48],
          [-84, 326, -78],
          [84, 326, -78],
          [84, 326, 48],
        ],
        [3.2, 3.2, 3.2, 3.2],
        AGED_BRASS,
        8,
      );
      for (const [gx, gz] of [
        [-84, 48],
        [-84, -78],
        [84, -78],
        [84, 48],
      ] as const) {
        addDrum(mesh, [gx, 315, gz], 12, 3.2, 3.2, AGED_BRASS, AGED_BRASS, 8);
      }

      // Arched cathedral firebox door with brass barrel hinges, Gothic lattice
      // mullions over the animated fire, and coiled brass cool-touch latch.
      const mouth = 79.4;
      addBox(mesh, [-66, 84, 76], [66, 98, 84], stoveTrim);
      addBox(mesh, [-66, 214, 76], [66, 232, 84], stoveTrim);
      addBox(mesh, [-50, 232, 76], [50, 244, 84], stoveTrim);
      addBox(mesh, [-66, 98, 76], [-52, 214, 84], stoveTrim);
      addBox(mesh, [52, 98, 76], [66, 214, 84], stoveTrim);
      // Decorative arch spandrels framing the upper corners of the glass window.
      addTriangle(
        mesh,
        [-52, 214, 83.2],
        [-28, 214, 83.2],
        [-52, 190, 83.2],
        DARK_IRON,
      );
      addTriangle(
        mesh,
        [52, 214, 83.2],
        [52, 190, 83.2],
        [28, 214, 83.2],
        DARK_IRON,
      );
      // Animated fire & glowing ember bed behind the arched lattice.
      addQuad(
        mesh,
        [-52, 98, mouth],
        [52, 98, mouth],
        [52, 214, mouth],
        [-52, 214, mouth],
        { color: WHITE, material: MATERIAL.fire },
        true,
      );
      // Vertical & crossed iron mullions + bottom ember guard bar.
      for (const gx of [-22, 22]) {
        addBox(
          mesh,
          [gx - 3, 98, mouth],
          [gx + 3, 214, mouth + 3.2],
          DARK_IRON,
        );
      }
      addBox(mesh, [-52, 118, mouth], [52, 124, mouth + 3.5], DARK_IRON);
      // Upper Gothic arch struts meeting at center keystone.
      addTube(
        mesh,
        [
          [-22, 192, mouth + 1.8],
          [0, 212, mouth + 1.8],
          [22, 192, mouth + 1.8],
        ],
        [3.2, 3.2, 3.2],
        DARK_IRON,
        6,
      );
      // Two brass barrel hinges on the left side of the firebox door.
      for (const hy of [112, 194]) {
        addDrum(mesh, [-67, hy, 82], 18, 4.5, 4.5, AGED_BRASS, AGED_BRASS, 10);
      }
      // Coiled brass cool-touch spring handle & latch on the right side.
      addBox(mesh, [64, 148, 78], [74, 166, 86], DARK_IRON);
      addDrum(mesh, [71, 134, 88], 38, 5.2, 5.2, AGED_BRASS, AGED_BRASS, 10);
      addEllipsoid(mesh, [71, 174, 88], [6, 5, 6], AGED_BRASS, 10, 3);
      addEllipsoid(mesh, [71, 132, 88], [6, 5, 6], AGED_BRASS, 10, 3);

      // Smooth matte-black stovepipe with stepped collars & brass flue damper key.
      addDrum(mesh, [0, 314, -20], 20, 35, 27, stoveTrim, DARK_IRON, 14);
      addDrum(mesh, [0, 332, -20], 638, 24, 24, DARK_IRON, DARK_IRON, 14);
      addDrum(mesh, [0, 560, -20], 10, 27, 27, stoveTrim, stoveTrim, 14);
      addDrum(mesh, [0, 922, -20], 26, 39, 36, stoveTrim, DARK_IRON, 14);
      // Little brass flue damper key projecting from the right side of the pipe.
      withTransform(
        mesh,
        multiply(translation([24, 438, -20]), rotationZ(-Math.PI / 2)),
        () => {
          addDrum(mesh, [0, 0, 0], 18, 3, 2.5, AGED_BRASS, AGED_BRASS, 8);
          addEllipsoid(mesh, [0, 20, 0], [4, 7, 4], AGED_BRASS, 8, 3);
        },
      );

      // Sculpted burnished copper tea kettle simmering on the front-right hotplate.
      addDrum(mesh, [36, 318, 26], 20, 29, 31, COPPER, COPPER, 14);
      addDrum(mesh, [36, 338, 26], 18, 31, 21, COPPER, COPPER, 14);
      addEllipsoid(mesh, [36, 356, 26], [20, 9, 20], COPPER, 14, 4);
      addDrum(mesh, [36, 363, 26], 10, 5.5, 7.5, WALNUT, WALNUT, 10);
      // Graceful curved swan-neck copper spout.
      addTube(
        mesh,
        [
          [58, 330, 30],
          [70, 336, 33],
          [76, 349, 35],
          [82, 362, 37],
          [88, 366, 38],
        ],
        [7.5, 6.2, 5.2, 4.4, 3.8],
        COPPER,
        10,
      );
      // Smooth arched iron bail handle topped with a turned walnut grip.
      addTube(
        mesh,
        [
          [36, 350, 2],
          [36, 372, 2],
          [36, 384, 14],
          [36, 386, 26],
          [36, 384, 38],
          [36, 372, 50],
          [36, 350, 50],
        ],
        [2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6],
        DARK_IRON,
        8,
      );
      withTransform(
        mesh,
        multiply(translation([36, 386, 13]), rotationX(Math.PI / 2)),
        () => addDrum(mesh, [0, 0, 0], 26, 4.8, 4.8, WALNUT, WALNUT, 10),
      );
    },
  );

  // Curved wrought-iron firewood cradle beside the hearth holding split logs.
  const birchBark = dusty([0.84, 0.8, 0.72]);
  const oakBark = wood([0.36, 0.24, 0.15]);
  const splitHeart = wood([0.78, 0.62, 0.4]);
  withTransform(
    mesh,
    multiply(translation([-865, 0, -268]), rotationY(radians(8))),
    () => {
      // Curved wrought-iron U-hoops & stretcher bars.
      for (const hz of [-52, 52]) {
        addTube(
          mesh,
          [
            [-54, 84, hz],
            [-52, 24, hz],
            [-36, 8, hz],
            [36, 8, hz],
            [52, 24, hz],
            [54, 84, hz],
          ],
          [4.2, 4.2, 4.5, 4.5, 4.2, 4.2],
          DARK_IRON,
          8,
        );
      }
      for (const hx of [-48, 48]) {
        addBox(mesh, [hx - 3, 12, -52], [hx + 3, 18, 52], DARK_IRON);
      }
      for (const [lx, ly, lz, yaw, bark] of [
        [-22, 27, 0, 5, birchBark],
        [10, 27, 4, -4, oakBark],
        [30, 33, -3, 7, birchBark],
        [-8, 53, -2, -6, oakBark],
        [18, 55, 2, 4, birchBark],
      ] as const) {
        withTransform(
          mesh,
          multiply(
            translation([lx, ly, lz]),
            multiply(rotationY(radians(yaw)), rotationX(Math.PI / 2)),
          ),
          () => addDrum(mesh, [0, -48, 0], 96, 14, 13, bark, splitHeart, 12),
        );
      }
    },
  );

  // Standing wrought-iron hearth tool rack (hooked poker, shovel & brass pommels).
  addDrum(mesh, [-735, 0, -322], 12, 24, 20, DARK_IRON, stoveTrim, 12);
  addDrum(mesh, [-735, 12, -322], 138, 4.5, 4, DARK_IRON, DARK_IRON, 10);
  addEllipsoid(mesh, [-735, 154, -322], [7, 7, 7], AGED_BRASS, 10, 3);
  addBox(mesh, [-752, 138, -325], [-718, 143, -319], DARK_IRON);
  // Hanging hooked poker & ash shovel with turned brass handles.
  addDrum(mesh, [-722, 16, -320], 112, 2.8, 2.8, DARK_IRON, DARK_IRON, 8);
  addDrum(mesh, [-722, 126, -320], 14, 4.2, 3.6, AGED_BRASS, AGED_BRASS, 8);
  addBox(mesh, [-722, 18, -322], [-710, 23, -318], DARK_IRON);
  addDrum(mesh, [-748, 18, -324], 110, 2.8, 2.8, DARK_IRON, DARK_IRON, 8);
  addDrum(mesh, [-748, 126, -324], 14, 4.2, 3.6, AGED_BRASS, AGED_BRASS, 8);
  addBox(mesh, [-757, 12, -330], [-739, 34, -318], DARK_IRON);
}

/** Low walnut sideboard beneath the front wall shelf, holding vinyl records,
    a vintage walnut-and-cream tabletop radio, and a catchall bowl so the
    front wall feels anchored and lived-in. */
function buildSideboard(mesh: Mesh): void {
  const x0 = -220;
  const x1 = 130;
  const z0 = -D + 6;
  const z1 = -D + 114;
  const topY = 228;
  const bodyLow = 56;
  const midX = -46;

  // Four tapered walnut legs.
  for (const [lx, lz, sx, sz] of [
    [x0 + 24, z0 + 22, 0.08, -0.06],
    [x1 - 24, z0 + 22, -0.08, -0.06],
    [x0 + 24, z1 - 22, 0.08, 0.06],
    [x1 - 24, z1 - 22, -0.08, 0.06],
  ] as const) {
    splayedLeg(mesh, lx, lz, bodyLow, sx, sz, 7, 11, WALNUT);
  }

  // Cabinet carcass: top, bottom, sides, back, and center divider.
  addBox(mesh, [x0 - 4, topY - 14, z0 - 2], [x1 + 4, topY, z1 + 4], OAK);
  addBox(mesh, [x0, bodyLow, z0], [x1, bodyLow + 14, z1], WALNUT);
  addBox(mesh, [x0, bodyLow + 14, z0], [x0 + 16, topY - 14, z1], WALNUT);
  addBox(mesh, [x1 - 16, bodyLow + 14, z0], [x1, topY - 14, z1], WALNUT);
  addBox(
    mesh,
    [midX - 7, bodyLow + 14, z0],
    [midX + 7, topY - 14, z1 - 2],
    WALNUT,
  );
  addBox(
    mesh,
    [x0 + 14, bodyLow + 14, z0],
    [x1 - 14, topY - 14, z0 + 12],
    wood([0.3, 0.19, 0.12]),
  );

  // Left half: slatted tambour wood door with brass handle.
  addBox(
    mesh,
    [x0 + 16, bodyLow + 16, z1 - 10],
    [midX - 7, topY - 16, z1 - 2],
    wood([0.52, 0.34, 0.2]),
  );
  for (let i = 0; i < 8; i++) {
    const sx = lerp(x0 + 24, midX - 18, i / 7);
    addBox(
      mesh,
      [sx - 2, bodyLow + 22, z1 - 2],
      [sx + 2, topY - 22, z1 + 1],
      wood([0.34, 0.21, 0.13]),
    );
  }
  addBox(mesh, [midX - 24, 128, z1], [midX - 16, 158, z1 + 6], AGED_BRASS);

  // Right half: open vinyl record cubby packed with colourful LP spines.
  const sleeves: readonly Vec3[] = [
    [0.84, 0.26, 0.2],
    [0.92, 0.86, 0.74],
    [0.2, 0.38, 0.56],
    [0.9, 0.68, 0.22],
    [0.24, 0.48, 0.36],
    [0.64, 0.24, 0.38],
    [0.88, 0.48, 0.24],
    [0.26, 0.28, 0.34],
    [0.84, 0.78, 0.62],
  ];
  let rx = midX + 14;
  sleeves.forEach((col, i) => {
    const lean =
      i === sleeves.length - 1
        ? radians(-11)
        : radians((random(i + 91) - 0.5) * 4);
    withTransform(
      mesh,
      multiply(translation([rx, bodyLow + 14, z0 + 18]), rotationZ(lean)),
      () => addBox(mesh, [0, 0, 0], [8, 128, 86], dusty(col)),
    );
    rx += 14.5;
  });

  // Vintage walnut-and-cream tabletop radio sitting slightly angled on the left.
  withTransform(
    mesh,
    multiply(translation([-128, topY, z0 + 54]), rotationY(radians(12))),
    () => {
      addBox(mesh, [-56, 0, -32], [56, 62, 32], WALNUT);
      addBox(mesh, [-48, 8, 32], [48, 54, 35], dusty([0.92, 0.87, 0.76]));
      // Speaker slats on left, tuning dial & brass knobs on right.
      for (let s = 0; s < 5; s++) {
        const sy = 14 + s * 8;
        addBox(mesh, [-42, sy, 35], [4, sy + 3, 37], wood([0.32, 0.21, 0.13]));
      }
      addBox(mesh, [12, 34, 35], [42, 48, 37], plain([0.16, 0.22, 0.2]));
      for (const kx of [19, 35]) {
        withTransform(
          mesh,
          multiply(translation([kx, 20, 35]), rotationX(Math.PI / 2)),
          () => addDrum(mesh, [0, 0, 0], 6, 5.5, 4.5, AGED_BRASS),
        );
      }
    },
  );

  // Glazed ceramic catchall bowl on the right side of the sideboard.
  addDrum(
    mesh,
    [66, topY, z0 + 58],
    22,
    22,
    30,
    enamel([0.78, 0.36, 0.24]),
    dusty([0.88, 0.82, 0.7]),
  );
}

/** Front-right entryway: wooden coat-peg rail with hanging olive jacket and
    knit scarf, slatted shoe bench with boots, umbrella crock, and doormat. */
function buildEntryway(mesh: Mesh): void {
  const coatOlive = linen([0.33, 0.43, 0.29]);
  const coatDark = linen([0.24, 0.32, 0.21]);
  const scarfMustard = knit([0.86, 0.62, 0.2]);
  const leather = wood([0.38, 0.22, 0.13]);

  // Wall-mounted oak coat-peg rail on the front-right wall.
  addBox(mesh, [710, 548, -D + 2], [935, 582, -D + 16], OAK);
  for (const px of [745, 800, 855, 905]) {
    withTransform(
      mesh,
      multiply(translation([px, 565, -D + 16]), rotationX(Math.PI / 2)),
      () => addDrum(mesh, [0, 0, 0], 22, 5.5, 7, WALNUT),
    );
  }
  // Olive wool jacket hanging casually on the second peg.
  withTransform(
    mesh,
    multiply(translation([800, 560, -D + 30]), rotationZ(radians(3))),
    () => {
      addBox(mesh, [-42, -238, -14], [42, -4, 22], coatOlive);
      addBox(mesh, [-50, -210, -8], [-32, -24, 16], coatDark);
      addBox(mesh, [32, -214, -8], [50, -24, 16], coatDark);
      addBox(mesh, [-16, -24, -12], [16, 8, 16], coatDark);
    },
  );
  // Mustard knit scarf draped from the third peg.
  withTransform(
    mesh,
    multiply(translation([855, 560, -D + 32]), rotationZ(radians(-4))),
    () => {
      addBox(mesh, [-14, -162, -10], [8, 4, 14], scarfMustard);
      addBox(mesh, [2, -196, -8], [20, -6, 12], scarfMustard);
    },
  );

  // Slatted oak entryway shoe bench underneath the coat rail.
  const bx0 = 712;
  const bx1 = 942;
  const bz0 = -D + 14;
  const bz1 = -D + 158;
  addBox(mesh, [bx0, 170, bz0], [bx1, 188, bz1], OAK);
  for (const lx of [bx0 + 12, bx1 - 28]) {
    for (const lz of [bz0 + 12, bz1 - 28]) {
      addBox(mesh, [lx, 0, lz], [lx + 16, 170, lz + 16], WALNUT);
    }
  }
  for (let i = 0; i < 4; i++) {
    const sz = lerp(bz0 + 26, bz1 - 26, i / 3);
    addBox(mesh, [bx0 + 16, 48, sz - 7], [bx1 - 16, 58, sz + 7], OAK);
  }
  // Pair of worn leather boots resting askew on the lower shoe rack.
  for (const [ox, oz, deg] of [
    [784, bz0 + 78, -14],
    [836, bz0 + 88, 11],
  ] as const) {
    withTransform(
      mesh,
      multiply(translation([ox, 58, oz]), rotationY(radians(deg))),
      () => {
        addBox(mesh, [-15, 0, -22], [15, 32, 34], leather);
        addBox(mesh, [-14, 32, -22], [14, 78, 8], leather);
      },
    );
  }

  // Ceramic umbrella crock tucked beside the bench near the door.
  addDrum(
    mesh,
    [908, 0, -565],
    112,
    28,
    32,
    enamel([0.24, 0.38, 0.44]),
    plain([0.08, 0.1, 0.12]),
  );
  withTransform(
    mesh,
    multiply(translation([904, 100, -565]), rotationZ(radians(11))),
    () => {
      addDrum(mesh, [0, 0, 0], 110, 6, 4, linen([0.74, 0.24, 0.2]));
      addDrum(mesh, [0, 108, 0], 26, 4.5, 4.5, WALNUT);
    },
  );

  // Woven coir doormat inside the front door: low, so the door clears it.
  addBox(
    mesh,
    [W - 236, 0, DOOR.z0 - 6],
    [W - 20, 3, DOOR.z1 + 6],
    knit([0.64, 0.49, 0.31]),
  );
}

/** Back-right cabin kitchenette / pantry hutch: sage-painted timber base
    cabinets, butcher-block oak countertop, glazed ceramic backsplash, upper
    floating dish shelves, stacked ceramic ware, spice jars, and brass teapot. */
function buildKitchenette(mesh: Mesh): void {
  const z0 = 96;
  const z1 = 676;
  const frontX = W - 214;
  const counterY = 332;
  const sageCab = dusty([0.44, 0.54, 0.46]);
  const sageRecess = dusty([0.35, 0.45, 0.38]);
  const ceramicCream = enamel([0.93, 0.9, 0.82]);
  const ceramicClay = enamel([0.78, 0.38, 0.24]);
  const tinRed = enamel([0.8, 0.22, 0.19]);

  // Base cabinet carcass & dark toe-kick.
  addBox(mesh, [frontX + 18, 0, z0 + 6], [W - 2, 34, z1 - 6], WALNUT);
  addBox(
    mesh,
    [frontX + 4, 34, z0 + 4],
    [W - 2, counterY - 22, z1 - 4],
    sageCab,
  );
  // Three shaker cabinet door fronts with brass pulls.
  for (let i = 0; i < 3; i++) {
    const dz0 = lerp(z0 + 14, z1 - 14, i / 3) + 6;
    const dz1 = lerp(z0 + 14, z1 - 14, (i + 1) / 3) - 6;
    addBox(
      mesh,
      [frontX, 50, dz0],
      [frontX + 5, counterY - 38, dz1],
      sageRecess,
    );
    addBox(
      mesh,
      [frontX - 6, 224, (dz0 + dz1) / 2 - 4],
      [frontX, 260, (dz0 + dz1) / 2 + 4],
      AGED_BRASS,
    );
  }

  // Thick butcher-block oak countertop.
  addBox(
    mesh,
    [frontX - 12, counterY - 22, z0 - 6],
    [W - 1, counterY, z1 + 6],
    OAK,
  );

  // Glazed cream & sage ceramic tile backsplash on the right wall.
  addBox(mesh, [W - 10, counterY, z0], [W - 1, 526, z1], tile(1));

  // Two floating oak dish shelves with dark iron brackets.
  for (const sy of [536, 658]) {
    addBox(mesh, [W - 118, sy - 14, z0 + 18], [W - 2, sy, z1 - 18], OAK);
    for (const bz of [z0 + 58, (z0 + z1) / 2, z1 - 58]) {
      addBox(
        mesh,
        [W - 92, sy - 64, bz - 5],
        [W - 2, sy - 14, bz + 5],
        DARK_IRON,
      );
    }
  }

  // Countertop items: oak cutting board, red coffee tin, brass teapot, 2 mugs.
  withTransform(
    mesh,
    multiply(translation([frontX + 94, counterY, 214]), rotationY(radians(8))),
    () => {
      addBox(mesh, [-44, 0, -64], [44, 10, 64], wood([0.74, 0.56, 0.34]));
      addEllipsoid(mesh, [6, 28, -8], [26, 18, 38], dusty([0.76, 0.52, 0.28]));
    },
  );
  addDrum(mesh, [frontX + 128, counterY, 378], 58, 22, 22, tinRed, AGED_BRASS);
  // Burnished brass teapot / French press.
  addDrum(mesh, [frontX + 102, counterY, 474], 54, 24, 20, AGED_BRASS);
  addEllipsoid(
    mesh,
    [frontX + 102, counterY + 54, 474],
    [20, 8, 20],
    AGED_BRASS,
  );
  addBox(
    mesh,
    [frontX + 70, counterY + 14, 470],
    [frontX + 80, counterY + 46, 478],
    WALNUT,
  );
  // Two stoneware mugs near the front edge.
  addDrum(
    mesh,
    [frontX + 86, counterY, 568],
    34,
    15,
    16,
    ceramicCream,
    dusty([0.2, 0.12, 0.08]),
  );
  addDrum(
    mesh,
    [frontX + 116, counterY, 608],
    34,
    15,
    16,
    ceramicClay,
    dusty([0.2, 0.12, 0.08]),
  );

  // Lower dish shelf (y = 536): stacked ceramic plates & terracotta bowls.
  for (let p = 0; p < 5; p++) {
    addDrum(mesh, [W - 62, 536 + p * 8, 210], 7, 34, 38, ceramicCream);
  }
  for (let b = 0; b < 3; b++) {
    addDrum(
      mesh,
      [W - 62, 536 + b * 18, 336],
      18,
      20,
      30,
      ceramicClay,
      ceramicCream,
    );
  }
  // Three glass pantry jars with visible dry goods inside.
  const pantryFill: readonly Vec3[] = [
    [0.86, 0.72, 0.42],
    [0.64, 0.32, 0.22],
    [0.36, 0.46, 0.3],
  ];
  pantryFill.forEach((col, i) => {
    const jz = 452 + i * 64;
    addDrum(mesh, [W - 60, 537, jz], 34 + i * 6, 15, 15, dusty(col));
    addDrum(mesh, [W - 60, 536, jz], 60, 20, 20, {
      color: [0.82, 0.9, 0.86],
      material: MATERIAL.jar,
    });
    addDrum(mesh, [W - 60, 594, jz], 10, 21, 21, OAK);
  });

  // Upper shelf (y = 658): enamel pitcher, stacked cookbooks, ceramic vase.
  addDrum(mesh, [W - 62, 658, 240], 68, 24, 18, enamel([0.22, 0.42, 0.56]));
  for (const [bz, w, h, col] of [
    [358, 18, 76, [0.76, 0.26, 0.2] as Vec3],
    [380, 16, 68, [0.88, 0.72, 0.26] as Vec3],
    [400, 20, 82, [0.24, 0.44, 0.36] as Vec3],
  ] as const) {
    addBox(mesh, [W - 96, 658, bz], [W - 22, 658 + h, bz + w], dusty(col));
  }
  addDrum(mesh, [W - 60, 658, 558], 72, 22, 14, ceramicClay);
}

/** Everything in the hut that keeps its shape. */
export function buildHut(mesh: Mesh): void {
  const { x0, y0, x1, y1 } = WINDOW;

  addQuad(mesh, [-W, 0, D], [W, 0, D], [W, 0, -D], [-W, 0, -D], {
    color: WHITE,
    material: MATERIAL.floor,
  });

  // The wall in front of you, around the window. Overlapping strips prevent
  // cracks when the shader snaps vertices to whole pixels.
  wallPanel(mesh, 0, -W, 0, x0, EAVE);
  wallPanel(mesh, 0, x1, 0, W, EAVE);
  wallPanel(mesh, 0, x0 - 8, 0, x1 + 8, y0, 0.6);
  wallPanel(mesh, 0, x0 - 8, y1, x1 + 8, EAVE, 0.6);
  wallPanel(mesh, 0, -W, EAVE - 8, W, EAVE + 8, 0.6);
  wallPanel(mesh, 1, -D, 0, D, EAVE);
  wallPanel(mesh, 2, -W, 0, W, EAVE);
  wallPanel(mesh, 3, -D, 0, D, EAVE);
  // The pointed gable tops of the front and back walls.
  for (const [id, z] of [
    [0, -D],
    [2, D],
  ] as const) {
    addTriangle(mesh, [-W, EAVE, z], [W, EAVE, z], [0, RIDGE, z], {
      color: WHITE,
      material: MATERIAL.wall,
      extra: [id, 0],
    });
  }

  // The vaulted cedar roof, rafters, tie-beams, king-posts, and wall posts.
  const roof: Paint = { color: WHITE, material: MATERIAL.roof };
  addQuad(
    mesh,
    [-W, EAVE, -D],
    [-W, EAVE, D],
    [0, RIDGE, D],
    [0, RIDGE, -D],
    roof,
  );
  addQuad(
    mesh,
    [W, EAVE, D],
    [W, EAVE, -D],
    [0, RIDGE, -D],
    [0, RIDGE, D],
    roof,
  );
  const slope = Math.atan2(RIDGE - EAVE, W);
  const rafter = Math.hypot(RIDGE - EAVE, W);
  for (const z of [-700, -420, -140, 140, 420, 700]) {
    withTransform(
      mesh,
      multiply(translation([-W, EAVE, z]), rotationZ(slope)),
      () => addBox(mesh, [0, -46, -16], [rafter, 0, 16], BEAM),
    );
    withTransform(
      mesh,
      multiply(translation([W, EAVE, z]), rotationZ(Math.PI - slope)),
      () => addBox(mesh, [0, 0, -16], [rafter, 46, 16], BEAM),
    );
  }
  // Ridge beam, eave wall plates, cross tie-beams, and central king-posts.
  addBox(mesh, [-26, RIDGE - 78, -D], [26, RIDGE - 16, D], BEAM);
  addBox(mesh, [-W, EAVE - 28, -D], [-W + 26, EAVE + 8, D], BEAM);
  addBox(mesh, [W - 26, EAVE - 28, -D], [W, EAVE + 8, D], BEAM);
  for (const z of [-300, 250]) {
    addBox(mesh, [-W, EAVE - 32, z - 26], [W, EAVE + 22, z + 26], BEAM);
    addBox(mesh, [-18, EAVE + 22, z - 18], [18, RIDGE - 76, z + 18], BEAM);
  }
  // Timber corner posts framing all four corners of the studio.
  for (const [cx, cz] of [
    [-W, -D],
    [W - 40, -D],
    [-W, D - 40],
    [W - 40, D - 40],
  ] as const) {
    addBox(mesh, [cx, 0, cz], [cx + 40, EAVE, cz + 40], BEAM);
  }

  // Baseboard skirting (y = 0..62) and chair-rail dado molding (y = 282..298)
  // around every wall, stopping cleanly at the door and brick chimney breast.
  const skirting = wood([0.52, 0.36, 0.23]);
  const rail = wood([0.58, 0.4, 0.25]);
  // Front and back walls.
  addBox(mesh, [-W, 0, -D], [W, 62, -D + 12], skirting);
  addBox(mesh, [-W, 282, -D], [W, 298, -D + 16], rail);
  addBox(mesh, [-W, 0, D - 12], [W, 62, D], skirting);
  addBox(mesh, [-W, 282, D - 16], [W, 298, D], rail);
  // Left wall (split around the brick chimney breast).
  addBox(mesh, [-W, 0, -D], [-W + 12, 62, CHIMNEY_Z0], skirting);
  addBox(mesh, [-W, 282, -D], [-W + 16, 298, CHIMNEY_Z0], rail);
  addBox(mesh, [-W, 0, CHIMNEY_Z1], [-W + 12, 62, D], skirting);
  addBox(mesh, [-W, 282, CHIMNEY_Z1], [-W + 16, 298, D], rail);
  // Right wall (split around the front door).
  addBox(mesh, [W - 12, 0, -D], [W, 62, DOOR.z0 - 30], skirting);
  addBox(mesh, [W - 16, 282, -D], [W, 298, DOOR.z0 - 30], rail);
  addBox(mesh, [W - 12, 0, DOOR.z1 + 30], [W, 62, D], skirting);
  addBox(mesh, [W - 16, 282, DOOR.z1 + 30], [W, 298, D], rail);

  // The window: recessed jambs, deep timber casing, beveled sill, and mullions.
  const back = -D - WALL_THICKNESS;
  addQuad(
    mesh,
    [x0, y0, -D],
    [x0, y0, back],
    [x0, y1, back],
    [x0, y1, -D],
    TRIM,
  );
  addQuad(
    mesh,
    [x1, y0, -D],
    [x1, y0, back],
    [x1, y1, back],
    [x1, y1, -D],
    TRIM,
  );
  addQuad(
    mesh,
    [x0, y0, -D],
    [x1, y0, -D],
    [x1, y0, back],
    [x0, y0, back],
    TRIM,
  );
  addQuad(
    mesh,
    [x0, y1, -D],
    [x1, y1, -D],
    [x1, y1, back],
    [x0, y1, back],
    TRIM,
  );
  addBox(mesh, [x0 - 32, y0, -D], [x0, y1 + 34, -D + 14], TRIM);
  addBox(mesh, [x1, y0, -D], [x1 + 32, y1 + 34, -D + 14], TRIM);
  addBox(mesh, [x0 - 38, y1, -D], [x1 + 38, y1 + 36, -D + 18], TRIM);
  addBox(mesh, [x0 - 46, y0 - 22, -D], [x1 + 46, y0, -D + 66], TRIM);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  addBox(mesh, [cx - 9, y0, -D - 24], [cx + 9, y1, -D - 10], TRIM);
  addBox(mesh, [x0, cy - 9, -D - 24], [x1, cy + 9, -D - 10], TRIM);

  // Match the projected window at the backdrop depth, with a little bleed.
  addQuad(
    mesh,
    [-1100, 250, -1500],
    [-480, 250, -1500],
    [-480, 870, -1500],
    [-1100, 870, -1500],
    { color: WHITE, material: MATERIAL.sky },
    true,
  );

  // --- Furniture & Zones ---
  buildCouch(mesh);
  buildBedAndSleepingNook(mesh);
  buildStove(mesh);
  buildSideboard(mesh);
  buildEntryway(mesh);
  buildKitchenette(mesh);

  // Mid-century angled writing desk beneath the window, with drawer, desk
  // blotter, paperbacks, pencil cup, and glazed ceramic planter pot.
  const wtHalfW = WINDOW_TABLE.width / 2;
  const wtHalfD = WINDOW_TABLE.depth / 2;
  const wtH = WINDOW_TABLE.height;
  withTransform(
    mesh,
    multiply(translation(WINDOW_TABLE.at), rotationY(WINDOW_TABLE.yaw)),
    () => {
      addBox(
        mesh,
        [-wtHalfW, wtH - 16, -wtHalfD],
        [wtHalfW, wtH, wtHalfD],
        OAK,
      );
      addBox(
        mesh,
        [-wtHalfW + 14, wtH - 64, -wtHalfD + 12],
        [wtHalfW - 14, wtH - 16, wtHalfD - 12],
        WALNUT,
      );
      // Right-hand drawer front & brass cup pull.
      addBox(
        mesh,
        [8, wtH - 58, wtHalfD - 12],
        [wtHalfW - 22, wtH - 22, wtHalfD - 8],
        OAK,
      );
      addBox(
        mesh,
        [52, wtH - 44, wtHalfD - 8],
        [76, wtH - 36, wtHalfD - 2],
        AGED_BRASS,
      );
      for (const [lx, lz, sx, sz] of [
        [-wtHalfW + 24, -wtHalfD + 22, 0.07, -0.06],
        [wtHalfW - 24, -wtHalfD + 22, -0.07, -0.06],
        [-wtHalfW + 24, wtHalfD - 22, 0.07, 0.06],
        [wtHalfW - 24, wtHalfD - 22, -0.07, 0.06],
      ] as const) {
        splayedLeg(mesh, lx, lz, wtH - 16, sx, sz, 8, 13, WALNUT);
      }
      // Dark green desk blotter & pencil cup.
      addBox(
        mesh,
        [-98, wtH, -48],
        [6, wtH + 3, 44],
        linen([0.19, 0.36, 0.28]),
      );
      addDrum(
        mesh,
        [-96, wtH, -38],
        34,
        11,
        13,
        enamel([0.82, 0.64, 0.24]),
        plain([0.1, 0.1, 0.1]),
      );
      // Skewed stack of two paperbacks beside the plant.
      withTransform(
        mesh,
        multiply(translation([-52, wtH + 3, -6]), rotationY(radians(-15))),
        () =>
          addBox(mesh, [-40, 0, -26], [40, 15, 26], dusty([0.24, 0.42, 0.36])),
      );
      withTransform(
        mesh,
        multiply(translation([-48, wtH + 18, -2]), rotationY(radians(10))),
        () =>
          addBox(mesh, [-34, 0, -22], [34, 12, 22], dusty([0.88, 0.8, 0.64])),
      );
      // Cobweb anchored under the walnut apron and hugging the splayed
      // front-left leg so it stays completely clear of the drawer and tabletop.
      web(
        mesh,
        [-90, wtH - 64, 55],
        [118, 0, 0],
        [6.7, -118, -8],
        0.37,
        0.3,
        0.86,
      );
    },
  );
  // Glazed ribbed ceramic planter pot at POT (world space, matching plant leaves).
  addDrum(
    mesh,
    POT,
    60,
    30,
    40,
    enamel([0.78, 0.41, 0.25]),
    dusty([0.2, 0.14, 0.1]),
  );
  addDrum(
    mesh,
    [POT[0], POT[1] + 46, POT[2]],
    15,
    42,
    43,
    enamel([0.22, 0.44, 0.48]),
    dusty([0.2, 0.14, 0.1]),
  );

  // The coffee table and the TV move: see buildCoffeeTable and buildTv.

  // Front-wall floating oak shelf above your phone, on forged dark-iron
  // brackets. It stays bare: the candle goes there late in the run.
  addBox(
    mesh,
    [SHELF_X0, SHELF - 16, -D],
    [SHELF_X1, SHELF, -D + SHELF_DEPTH],
    OAK,
  );
  for (const bx of [SHELF_X0 + 26, SHELF_X1 - 38]) {
    addBox(
      mesh,
      [bx, SHELF - 72, -D],
      [bx + 10, SHELF - 16, -D + 12],
      DARK_IRON,
    );
    addBox(
      mesh,
      [bx, SHELF - 24, -D + 10],
      [bx + 10, SHELF - 16, -D + 76],
      DARK_IRON,
    );
    withTransform(
      mesh,
      multiply(
        translation([bx + 5, SHELF - 66, -D + 10]),
        rotationX(radians(44)),
      ),
      () => addBox(mesh, [-4, 0, -4], [4, 72, 4], DARK_IRON),
    );
  }
  // Woven Nordic/kilim medallion rug laid slightly off-axis where the sun
  // falls between the couch, hearth, and TV.
  withTransform(
    mesh,
    multiply(translation([-10, 1.2, -245]), rotationY(radians(4))),
    () =>
      addQuad(
        mesh,
        [-310, 0, 245],
        [310, 0, 245],
        [310, 0, -245],
        [-310, 0, -245],
        { color: WHITE, material: MATERIAL.rug },
        true,
      ),
  );

  // Enamelled forest-green dome pendant lamp hanging from the front tie-beam.
  // Nobody ever gets up to switch it on.
  addBox(mesh, [-46.5, 694, -301.5], [-43.5, EAVE - 32, -298.5], DARK_IRON);
  addDrum(mesh, [-45, 680, -300], 18, 10, 8, AGED_BRASS);
  addDrum(
    mesh,
    [-45, 646, -300],
    38,
    58,
    18,
    enamel([0.19, 0.42, 0.34]),
    enamel([0.92, 0.88, 0.76]),
  );
  addEllipsoid(mesh, [-45, 640, -300], [17, 22, 17], dusty([0.95, 0.92, 0.82]));

  // Vintage brass-rimmed wall clock above the TV: walnut body, burnished
  // brass bezel, cream enamel dial, and crisp hour indices.
  const clockRadius = 74;
  withTransform(
    mesh,
    multiply(translation(CLOCK), rotationX(Math.PI / 2)),
    () => {
      addDrum(
        mesh,
        [0, 0, 0],
        14,
        clockRadius + 4,
        clockRadius + 4,
        WALNUT,
        AGED_BRASS,
      );
      addDrum(
        mesh,
        [0, 13, 0],
        5,
        clockRadius - 3,
        clockRadius - 5,
        AGED_BRASS,
        dusty([0.96, 0.94, 0.86]),
      );
    },
  );
  for (let hour = 0; hour < 12; hour++) {
    const major = hour % 3 === 0;
    const wide = major ? 4.4 : 2.2;
    const inner = major ? 48 : 54;
    withTransform(
      mesh,
      multiply(
        translation([CLOCK[0], CLOCK[1], CLOCK[2] + 18.6]),
        rotationZ((-hour / 12) * Math.PI * 2),
      ),
      () =>
        addQuad(
          mesh,
          [-wide, inner, 0],
          [wide, inner, 0],
          [wide, 64, 0],
          [-wide, 64, 0],
          mark([0.12, 0.1, 0.09]),
        ),
    );
  }
  addEllipsoid(
    mesh,
    [CLOCK[0], CLOCK[1], CLOCK[2] + 20],
    [5.5, 5.5, 4],
    AGED_BRASS,
  );

  // The door opening in the right wall: timber casing and dark void behind it.
  addBox(mesh, [W - 14, 0, DOOR.z0 - 30], [W, DOOR.height + 30, DOOR.z0], TRIM);
  addBox(mesh, [W - 14, 0, DOOR.z1], [W, DOOR.height + 30, DOOR.z1 + 30], TRIM);
  addBox(
    mesh,
    [W - 14, DOOR.height, DOOR.z0 - 30],
    [W, DOOR.height + 34, DOOR.z1 + 30],
    TRIM,
  );
  addQuad(
    mesh,
    [W - 1, 0, DOOR.z0],
    [W - 1, 0, DOOR.z1],
    [W - 1, DOOR.height, DOOR.z1],
    [W - 1, DOOR.height, DOOR.z0],
    { color: WHITE, material: MATERIAL.dark },
  );

  // Cobwebs in exposed architectural corners and window panes, staggered so
  // they colonize the hut gradually without clipping into corner posts or door
  // trim.
  web(
    mesh,
    [-W + 40, EAVE + 17, -D + 3],
    [148, 69, 0],
    [0, -148, 0],
    0.14,
    0.14,
    0.72,
  );
  web(
    mesh,
    [W - 40, EAVE + 17, -D + 3],
    [-152, 71, 0],
    [0, -155, 0],
    0.58,
    0.22,
    0.8,
  );
  web(
    mesh,
    [-W + 3, EAVE - 32, -300],
    [148, 0, 0],
    [0, -148, 0],
    0.73,
    0.26,
    0.84,
  );
  web(mesh, [18, EAVE + 22, -300], [138, 0, 0], [0, 138, 0], 0.29, 0.34, 0.9);
  web(
    mesh,
    [W - 3, EAVE - 32, 250],
    [-122, 0, 0],
    [0, -112, 0],
    0.84,
    0.38,
    0.92,
  );
  web(mesh, [x1, y1, -D - 15], [-120, 0, 0], [0, -120, 0], 0.46, 0.16, 0.74);
  web(mesh, [x0, y0, -D - 15], [92, 0, 0], [0, 92, 0], 0.91, 0.42, 0.94);
}

/** The window panes, drawn last because you see through them. */
/** The low sculpted mid-century coffee table in front of the couch, in its
    own space: the hut moves it out of the TV's way as the push goes on. */
export function buildCoffeeTable(mesh: Mesh): void {
  const ctHalfW = COFFEE_TABLE.width / 2;
  const ctHalfD = COFFEE_TABLE.depth / 2;
  const ctH = COFFEE_TABLE.height;
  addBox(mesh, [-ctHalfW, ctH - 14, -ctHalfD], [ctHalfW, ctH, ctHalfD], WALNUT);
  addBox(
    mesh,
    [-ctHalfW + 10, ctH - 22, -ctHalfD + 10],
    [ctHalfW - 10, ctH - 14, ctHalfD - 10],
    wood([0.34, 0.21, 0.13]),
  );
  // Lower slatted magazine shelf.
  for (let s = 0; s < 5; s++) {
    const sz = lerp(-ctHalfD + 22, ctHalfD - 22, s / 4);
    addBox(mesh, [-ctHalfW + 22, 48, sz - 6], [ctHalfW - 22, 56, sz + 6], OAK);
  }
  for (const [lx, lz, sx, sz] of [
    [-ctHalfW + 22, -ctHalfD + 20, 0.08, -0.07],
    [ctHalfW - 22, -ctHalfD + 20, -0.08, -0.07],
    [-ctHalfW + 22, ctHalfD - 20, 0.08, 0.07],
    [ctHalfW - 22, ctHalfD - 20, -0.08, 0.07],
  ] as const) {
    splayedLeg(mesh, lx, lz, ctH - 16, sx, sz, 7, 11, WALNUT);
  }
  // Glazed stoneware mug on a cork coaster.
  addDrum(mesh, [-66, ctH, 18], 3, 24, 24, wood([0.74, 0.56, 0.36]));
  withTransform(
    mesh,
    multiply(translation([-66, ctH + 3, 18]), rotationY(radians(35))),
    () => {
      addDrum(
        mesh,
        [0, 0, 0],
        40,
        17,
        19,
        enamel([0.88, 0.38, 0.22]),
        dusty([0.22, 0.13, 0.09]),
      );
      addBox(mesh, [17, 10, -4], [28, 32, 4], enamel([0.88, 0.38, 0.22]));
    },
  );
  // Chunky remote control left pointing vaguely toward the TV.
  withTransform(
    mesh,
    multiply(translation([66, ctH, -16]), rotationY(radians(-26))),
    () => {
      addBox(mesh, [-9, 0, -26], [9, 7, 26], plain([0.14, 0.15, 0.17]));
      addBox(mesh, [2, 7, -21], [6, 8.5, -17], dusty([0.88, 0.22, 0.18]));
      addBox(mesh, [-6, 7, -11], [6, 8, 12], dusty([0.45, 0.46, 0.5]));
    },
  );
  // Open art magazine lying askew across the middle of the table.
  withTransform(
    mesh,
    multiply(translation([4, ctH, 16]), rotationY(radians(15))),
    () => {
      addBox(mesh, [-42, 0, -28], [42, 3.5, 28], dusty([0.92, 0.88, 0.78]));
      addBox(mesh, [-34, 3.5, -20], [-2, 4.4, 18], dusty([0.24, 0.46, 0.62]));
      addBox(mesh, [4, 3.5, -16], [34, 4.4, 2], dusty([0.86, 0.62, 0.24]));
    },
  );
  // Small brass candle saucer on the back-left corner.
  addDrum(mesh, [-84, ctH, -36], 6, 17, 19, AGED_BRASS);
  addDrum(mesh, [-84, ctH + 6, -36], 24, 9, 8.5, dusty([0.95, 0.91, 0.8]));
}

/** The mid-century fluted media credenza and two-tone wood-trim CRT
    television, in its own space: the hut moves it towards you, one push
    step at a time. */
export function buildTv(mesh: Mesh): void {
  const [st0, st1] = TV_STAND;
  const standDark = wood([0.36, 0.23, 0.14]);
  const standWarm = WALNUT;
  // Splayed legs + brass ferrules.
  for (const [lx, lz, sx, sz] of [
    [st0[0] + 24, st0[2] + 20, 0.08, -0.06],
    [st1[0] - 24, st0[2] + 20, -0.08, -0.06],
    [st0[0] + 24, st1[2] - 20, 0.08, 0.06],
    [st1[0] - 24, st1[2] - 20, -0.08, 0.06],
  ] as const) {
    splayedLeg(mesh, lx, lz, 48, sx, sz, 8, 12, standDark);
    addDrum(mesh, [lx, 0, lz], 10, 8.5, 9.2, AGED_BRASS);
  }
  // Credenza top, lower deck, side walls, back panel, and center partition.
  addBox(mesh, [st0[0], st1[1] - 18, st0[2]], st1, OAK);
  addBox(
    mesh,
    [st0[0] + 4, 46, st0[2] + 4],
    [st1[0] - 4, 62, st1[2] - 4],
    standWarm,
  );
  addBox(
    mesh,
    [st0[0] + 4, 62, st0[2] + 4],
    [st0[0] + 22, st1[1] - 18, st1[2] - 4],
    standWarm,
  );
  addBox(
    mesh,
    [st1[0] - 22, 62, st0[2] + 4],
    [st1[0] - 4, st1[1] - 18, st1[2] - 4],
    standWarm,
  );
  addBox(
    mesh,
    [st0[0] + 22, 62, st0[2] + 4],
    [st1[0] - 22, st1[1] - 18, st0[2] + 14],
    standDark,
  );
  addBox(mesh, [58, 62, st0[2] + 10], [72, st1[1] - 18, st1[2] - 6], standWarm);
  // Right-hand louvered cabinet door + brass knob.
  addBox(
    mesh,
    [72, 64, st1[2] - 12],
    [st1[0] - 22, st1[1] - 20, st1[2] - 4],
    wood([0.52, 0.34, 0.2]),
  );
  for (let s = 0; s < 5; s++) {
    const sx = lerp(82, st1[0] - 32, s / 4);
    addBox(
      mesh,
      [sx - 2, 72, st1[2] - 4],
      [sx + 2, st1[1] - 28, st1[2] - 1],
      standDark,
    );
  }
  addEllipsoid(mesh, [84, 128, st1[2] + 1], [6, 6, 5], AGED_BRASS);

  // Old cable box / VCR tucked slightly askew in the open left bay.
  withTransform(
    mesh,
    multiply(translation([-50, 62, 6]), rotationY(radians(4))),
    () => {
      addBox(mesh, [-84, 0, -56], [84, 46, 56], DARK_IRON);
      addBox(mesh, [-70, 20, 56], [30, 34, 58], plain([0.05, 0.05, 0.06]));
      addBox(mesh, [42, 18, 56], [70, 28, 59], {
        color: [0.25, 1.05, 0.55],
        material: MATERIAL.led,
        extra: [0, 0],
      });
    },
  );
  // Two VHS cassettes stacked slightly crooked atop the VCR.
  withTransform(
    mesh,
    multiply(translation([-78, 108, 4]), rotationY(radians(-10))),
    () => {
      addBox(mesh, [-36, 0, -24], [36, 13, 24], dusty([0.18, 0.19, 0.22]));
      addBox(mesh, [-32, 13, -22], [38, 26, 26], dusty([0.24, 0.22, 0.2]));
      addBox(mesh, [-28, 3, 24], [24, 10, 25], mark([0.88, 0.32, 0.22]));
      addBox(mesh, [-24, 16, 26], [28, 23, 27], mark([0.92, 0.78, 0.32]));
    },
  );

  // Two-tone 1980s wood-veneered CRT television cabinet, charcoal front,
  // brushed metal control strip, rotary dials, antennas, and live screen.
  const [tv0, tv1] = TV_CABINET;
  const tvWalnut = wood([0.42, 0.26, 0.16]);
  const casing = dusty([0.15, 0.16, 0.18]);
  const trim = iron([0.22, 0.23, 0.26]);
  const bezel = plain([0.07, 0.075, 0.09]);
  const chrome = brass([0.74, 0.76, 0.78]);
  // Woodgrain outer cabinet shell wrapping the charcoal front face.
  addBox(mesh, [tv0[0], tv0[1], -22], [tv1[0], tv1[1], tv1[2] - 8], tvWalnut);
  addBox(
    mesh,
    [tv0[0] + 6, tv0[1] + 6, tv1[2] - 10],
    [tv1[0] - 6, tv1[1] - 6, tv1[2]],
    casing,
  );
  addBox(
    mesh,
    [tv0[0] + 40, tv0[1] + 24, tv0[2]],
    [tv1[0] - 40, tv1[1] - 24, -22],
    dusty([0.12, 0.125, 0.14]),
  );
  // Deep recessed metallic bezel framing the CRT glass.
  const { x0: sx0, y0: sy0, x1: sx1, y1: sy1, z: szScreen } = TV_SCREEN;
  const bz0 = tv1[2];
  const bz1 = tv1[2] + 7;
  addBox(mesh, [sx0 - 10, sy1, bz0], [sx1 + 10, sy1 + 14, bz1], trim);
  addBox(mesh, [sx0 - 10, sy0 - 14, bz0], [sx1 + 10, sy0, bz1], trim);
  addBox(mesh, [sx0 - 10, sy0, bz0], [sx0, sy1, bz1], trim);
  addBox(mesh, [sx1, sy0, bz0], [sx1 + 10, sy1, bz1], trim);
  // The live news broadcast quad (matched by extractTvQuad in renderer.ts).
  addQuad(
    mesh,
    [sx0, sy0, szScreen],
    [sx1, sy0, szScreen],
    [sx1, sy1, szScreen],
    [sx0, sy1, szScreen],
    { color: WHITE, material: MATERIAL.tv },
    true,
  );
  // Right-hand brushed-metal control strip: speaker slats, chrome dials, LED.
  addBox(
    mesh,
    [94, 224, tv1[2]],
    [140, 444, tv1[2] + 2],
    iron([0.28, 0.29, 0.32]),
  );
  for (let slat = 0; slat < 6; slat++) {
    const sy = 252 + slat * 12;
    addBox(mesh, [98, sy, tv1[2] + 1.5], [136, sy + 5, tv1[2] + 3.5], bezel);
  }
  for (const ky of [394, 354]) {
    withTransform(
      mesh,
      multiply(translation([117, ky, tv1[2] + 1.5]), rotationX(Math.PI / 2)),
      () => addDrum(mesh, [0, 0, 0], 11, 13, 10, chrome, trim),
    );
  }
  addBox(mesh, [122, 232, tv1[2] + 1.5], [130, 240, tv1[2] + 4], {
    color: [1.35, 0.24, 0.18],
    material: MATERIAL.led,
    extra: [0, 0],
  });
  // Telescopic chrome rabbit-ear antennas with brass ball tips.
  addDrum(mesh, [-12, tv1[1], 14], 12, 22, 16, DARK_IRON);
  for (const tilt of [-0.62, 0.68]) {
    withTransform(
      mesh,
      multiply(translation([-12, tv1[1] + 10, 14]), rotationZ(tilt)),
      () => {
        addDrum(mesh, [0, 0, 0], 78, 2.4, 1.3, chrome);
        addEllipsoid(mesh, [0, 80, 0], [4.5, 4.5, 4.5], AGED_BRASS);
      },
    );
  }
}

export function buildGlass(mesh: Mesh): void {
  const { x0, y0, x1, y1 } = WINDOW;
  const z = -D - 17;
  addQuad(
    mesh,
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
    { color: WHITE, material: MATERIAL.glass },
    true,
  );
}

export type PropsState = {
  /** How far gone the hut is, 0 to 1. */
  decay: number;
  /** Whole seconds since local midnight. */
  clockSeconds: number;
  /** One mark on the wall per video seen. */
  tally: readonly boolean[];
  /** A flyer inside the door for each ad or piece of propaganda. */
  leaflets: readonly Vec3[];
  /** How far the door has crept open, 0 to 4 steps. */
  doorStep: number;
  /** The scale on the side table: -1 left pan down, 1 right, null level.
      A swing can carry it a little past 1. */
  scale: number | null;
  /** Faint glints beyond the glass late in the session. */
  eyes: boolean;
  /** Dark figures gathered outside the window. */
  figures: number;
  /** Padlocks hung on the window frame. */
  locks: number;
  /** How much of the candle on the shelf is left, 1 to 0 (burnt out). */
  candle: number;
  /** How far the TV has been shoved from its corner, 0 to 1: its feet
      leave pale scrapes on the floor behind it. */
  tv: number;
};

/** Where the TV's four feet touch the floor, in its own space. */
const TV_FEET: readonly Vec3[] = [
  [-141, 0, 62],
  [141, 0, 62],
  [-141, 0, -62],
  [141, 0, -62],
];

/** Pale scrapes on the floorboards where the TV's feet dragged, from its
    corner to where it stands now, so you can always see how far it came. */
function addTvScrapes(mesh: Mesh, share: number): void {
  if (share < 0.01) return;
  const paint = mark([0.72, 0.6, 0.44]);
  const steps = Math.max(2, Math.ceil(share * 24));
  for (const foot of TV_FEET) {
    let from = placeIn(tvPoseAt(0), foot);
    for (let i = 1; i <= steps; i++) {
      const to = placeIn(tvPoseAt((share * i) / steps), foot);
      const dx = to[0] - from[0];
      const dz = to[2] - from[2];
      const long = Math.hypot(dx, dz);
      if (long < 0.5) continue;
      // A thin strip either side of the line, just above the boards.
      const side = 4 / long;
      const nx = -dz * side;
      const nz = dx * side;
      const y = 0.6;
      addQuad(
        mesh,
        [from[0] - nx, y, from[2] - nz],
        [from[0] + nx, y, from[2] + nz],
        [to[0] + nx, y, to[2] + nz],
        [to[0] - nx, y, to[2] - nz],
        paint,
      );
      from = to;
    }
  }
}

/** The colour of a flyer: cream for an ad, red for propaganda. */
export function leafletColor(kind: "ad" | "red"): Vec3 {
  return kind === "ad" ? AD_PAPER : RED_PAPER;
}

/** Where a leaflet is on its way from under the door to where it lands
    (`at`, turned by `turn`), `flight` of the way there. It slips out flat
    along the floor, lifts and flutters as it glides, spins round and
    settles. */
function leafletInFlight(
  at: Vec3,
  turn: number,
  flight: number,
  seed: number,
): Mat4 {
  const landed = multiply(translation(at), rotationY(turn));
  if (flight >= 1) return landed;
  const t = clamp(flight, 0, 1);
  // Fast out from under the door, slowing as it comes down.
  const along = 1 - (1 - t) ** 3;
  const from: Vec3 = [
    W + 40,
    1.5,
    clamp(at[2] + (random(seed + 90) - 0.5) * 80, DOOR.z0 + 40, DOOR.z1 - 40),
  ];
  // Flat under the gap first, then up on the air and gently down.
  const up = clamp((t - 0.12) / 0.88, 0, 1);
  const lift = Math.sin(Math.PI * up) * (26 + random(seed + 91) * 18);
  const position: Vec3 = [
    lerp(from[0], at[0], along),
    lerp(from[1], at[1], along) + lift,
    lerp(from[2], at[2], along),
  ];
  const side = random(seed + 92) < 0.5 ? -1 : 1;
  const spin = side * radians(110 + random(seed + 93) * 80) * (1 - along);
  const flutter = (1 - t) * Math.sin(up * Math.PI * 3.5 + seed);
  return [
    translation(position),
    rotationY(turn + spin),
    rotationX(flutter * 0.45),
    rotationZ(flutter * 0.25 * side),
  ].reduce(multiply);
}

/** Bare stretches of wall the later tally groups go to, so they always sit
    on plaster and never on furniture, the window or the door. Each is a
    small grid: which wall (0 front, 1 left, 2 right, 3 back), where along
    it and how high its first cell's top left is, how many cells across
    and down, and how far apart. Along the wall, u is x on the front wall,
    z on the left, -z on the right and -x on the back. */
type TallyRegion = {
  wall: number;
  u: number;
  y: number;
  cols: number;
  rows: number;
};
const TALLY_CELL = [96, 92] as const;
const TALLY_REGIONS: readonly TallyRegion[] = [
  // Back wall, behind you, right of the bed nook.
  { wall: 3, u: -300, y: 820, cols: 7, rows: 4 },
  // Left wall, between the chimney breast and the bed.
  { wall: 1, u: -330, y: 810, cols: 3, rows: 4 },
  // Right wall, between the front corner and the door.
  { wall: 2, u: 520, y: 820, cols: 3, rows: 4 },
  // Front wall, above the coat rail.
  { wall: 0, u: 700, y: 860, cols: 2, rows: 3 },
  // Left wall, over the bed, past the painting.
  { wall: 1, u: 420, y: 830, cols: 4, rows: 3 },
  // Right wall, between the door and the kitchen.
  { wall: 2, u: -80, y: 840, cols: 2, rows: 2 },
  // Back wall, the kitchen end.
  { wall: 3, u: -880, y: 820, cols: 5, rows: 4 },
  // Left wall, in front of the chimney breast.
  { wall: 1, u: -800, y: 820, cols: 2, rows: 4 },
  // Front wall, above the curtain rod.
  { wall: 0, u: -780, y: 868, cols: 5, rows: 1 },
  // Right wall, above the kitchen shelves.
  { wall: 2, u: -676, y: 868, cols: 6, rows: 1 },
];

/** Where tally group `g` goes: a wall, along it, how high its top is. The
    regions take turns, so the marks spread round the room, and each
    fills its cells in reading order. */
function tallySpot(g: number): { wall: number; u: number; y: number } {
  if (g < TALLY.row) {
    return { wall: 0, u: TALLY.x + g * TALLY.gap, y: TALLY.y };
  }
  const visits = new Array<number>(TALLY_REGIONS.length).fill(0);
  let k = 0;
  for (let n = TALLY.row; n <= g; n++) {
    // The next region that still has room.
    for (let tries = 0; tries < TALLY_REGIONS.length; tries++) {
      const region = TALLY_REGIONS[k % TALLY_REGIONS.length];
      if (visits[k % TALLY_REGIONS.length] < region.cols * region.rows) break;
      k++;
    }
    const at = k % TALLY_REGIONS.length;
    const region = TALLY_REGIONS[at];
    const cell = visits[at];
    if (n === g) {
      return {
        wall: region.wall,
        u: region.u + (cell % region.cols) * TALLY_CELL[0],
        y: region.y - Math.floor(cell / region.cols) * TALLY_CELL[1],
      };
    }
    visits[at] = Math.min(cell + 1, region.cols * region.rows);
    k++;
  }
  return { wall: 0, u: TALLY.x, y: TALLY.y };
}

/** A point on a wall's face, turned to face into the room. */
function onWall(wall: number, u: number, y: number, lift: number): Mat4 {
  return wall === 0
    ? translation([u, y, -D + lift])
    : wall === 1
      ? multiply(translation([-W + lift, y, u]), rotationY(Math.PI / 2))
      : wall === 2
        ? multiply(translation([W - lift, y, -u]), rotationY(-Math.PI / 2))
        : multiply(translation([-u, y, D - lift]), rotationY(Math.PI));
}

/** One tally group, scratched in stroke by stroke: one stroke for each
    reel you pulled, four upright and the fifth across. The first groups
    are neat; later ones get slowly bigger and more crooked, like a
    madman keeping count. */
function addTallyGroup(
  mesh: Mesh,
  g: number,
  strokes: number,
  paint: Paint,
  redPaint: Paint,
  reds: readonly boolean[],
): void {
  const spot = tallySpot(g);
  // How far gone the counting is: nothing for the first row, all the way
  // only after about thirty groups.
  const mess = smoothstep(TALLY.row, 32, g);
  const size = 1 + 0.55 * mess;
  const tilt = (random(g * 8.4) - 0.5) * (0.08 + 0.9 * mess);
  const jitter = (TALLY_CELL[0] - 64 * size) * 0.5 * mess;
  const group = multiply(
    onWall(
      spot.wall,
      spot.u + (random(g * 2.9) - 0.5) * jitter,
      spot.y + (random(g * 4.7) - 0.5) * jitter,
      0.8 + (g % 5) * 0.08,
    ),
    multiply(rotationZ(tilt), scaling(size, size, 1)),
  );
  for (let i = 0; i < strokes; i++) {
    const across = i === 4;
    const r = g * 5 + i;
    const wobble = 2 + mess * 14;
    const lean = across
      ? radians(-58 + (random(r + 0.2) - 0.5) * wobble * 3)
      : radians((random(r) - 0.5) * (6 + wobble * 2));
    const half = across ? 33 : 21 + random(r + 0.5) * (3.5 + wobble * 0.6);
    const wide = 3.5 * (1 + (random(r + 0.9) - 0.5) * mess * 0.6);
    const sag = (random(r + 0.4) - 0.5) * wobble;
    const middle: Vec3 = across ? [23, -24, 0.4] : [4 + i * 13, -24 + sag, 0];
    const strokePaint = reds[r] ? redPaint : paint;
    withTransform(
      mesh,
      multiply(group, multiply(translation(middle), rotationZ(lean))),
      () =>
        addQuad(
          mesh,
          [-wide, -half, 0],
          [wide, -half, 0],
          [wide * (1 - 0.3 * mess), half, 0],
          [-wide * (1 - 0.3 * mess), half, 0],
          strokePaint,
        ),
    );
  }
}

/** The things in the hut that change shape as time goes by. `flights` says
    how far each leaflet is on its way in under the door, from 0 (just
    pushed) to 1 (lying still); a leaflet without one has landed. */
export function buildProps(
  mesh: Mesh,
  state: PropsState,
  flights: readonly number[] = [],
): void {
  const { decay, clockSeconds, tally, leaflets } = state;

  addTvScrapes(mesh, state.tv);

  // The tally: one stroke scratched into the wall for every reel you
  // pulled, in groups of five. Political / tunnel strokes turn crimson.
  const scratch = mark([0.2, 0.16, 0.13]);
  const crimson = mark([0.62, 0.14, 0.16]);
  const videos = tally.length;
  for (let g = 0; g * 5 < videos; g++) {
    addTallyGroup(
      mesh,
      g,
      Math.min(videos - g * 5, 5),
      scratch,
      crimson,
      tally,
    );
  }

  // The hands of the clock.
  const hand = mark([0.1, 0.09, 0.08]);
  const hands = [
    [(clockSeconds % 43200) / 43200, 36, 4.2, hand],
    [(clockSeconds % 3600) / 3600, 54, 2.6, hand],
    [(clockSeconds % 60) / 60, 59, 2.05, mark([0.88, 0.19, 0.08])],
  ] as const;
  hands.forEach(([turn, long, wide, paint], i) => {
    withTransform(
      mesh,
      multiply(
        translation([CLOCK[0], CLOCK[1], CLOCK[2] + 19.6 + i]),
        rotationZ(-turn * Math.PI * 2),
      ),
      () =>
        addQuad(
          mesh,
          [-wide, -8, 0],
          [wide, -8, 0],
          [wide * 0.6, long, 0],
          [-wide * 0.6, long, 0],
          paint,
        ),
    );
  });

  // The lush potted plant by the window: stands proud in daylight, then droops
  // and browns as the scroll drags on.
  const wilt = smoothstep(0.08, 0.8, decay);
  for (let i = 0; i < LEAVES; i++) {
    const turn = radians(i * 137.5);
    const out: Vec3 = [Math.cos(turn), 0, Math.sin(turn)];
    const side: Vec3 = [-out[2], 0, out[0]];
    const long = lerp(45, 31, wilt) * (0.82 + 0.36 * random(i + 3));
    const color = mix(
      [0.16 + 0.1 * random(i), 0.54 + 0.14 * random(i + 1), 0.25],
      [0.36, 0.25, 0.13],
      smoothstep(0.1, 0.9, wilt + (random(i + 2) - 0.5) * 0.3),
    );
    const leaf = plain(color);
    let at: Vec3 = [POT[0] + out[0] * 6, POT[1] + 58, POT[2] + out[2] * 6];
    let rise = radians(lerp(74, 28, wilt) - random(i + 4) * 16);
    let width = 4.5;
    for (let part = 0; part < 3; part++) {
      const next: Vec3 = [
        at[0] + out[0] * Math.cos(rise) * long,
        at[1] + Math.sin(rise) * long,
        at[2] + out[2] * Math.cos(rise) * long,
      ];
      const nextWidth = [lerp(19, 10, wilt), lerp(15, 7.5, wilt), 0.5][part];
      addQuad(
        mesh,
        [at[0] - side[0] * width, at[1], at[2] - side[2] * width],
        [at[0] + side[0] * width, at[1], at[2] + side[2] * width],
        [next[0] + side[0] * nextWidth, next[1], next[2] + side[2] * nextWidth],
        [next[0] - side[0] * nextWidth, next[1], next[2] - side[2] * nextWidth],
        leaf,
      );
      at = next;
      width = nextWidth;
      rise -= radians(lerp(20, 58, wilt));
    }
  }

  // Woven terracotta-linen curtains on a forged iron rod with brass finials.
  // The right curtain slips off its rings as decay deepens.
  const { x0, y0, x1, y1 } = WINDOW;
  const top = y1 + 48;
  withTransform(
    mesh,
    multiply(translation([x0 - 102, top, -D + 20]), rotationZ(-Math.PI / 2)),
    () => addDrum(mesh, [0, 0, 0], x1 - x0 + 204, 4.5, 4.5, DARK_IRON),
  );
  addEllipsoid(mesh, [x0 - 106, top, -D + 20], [10, 10, 10], AGED_BRASS);
  addEllipsoid(mesh, [x1 + 106, top, -D + 20], [10, 10, 10], AGED_BRASS);

  const slipped = radians(15) * smoothstep(0.45, 0.9, decay);
  for (const [hook, way, turn] of [
    [x0 - 84, 1, 0],
    [x1 + 84, -1, slipped],
  ] as const) {
    withTransform(
      mesh,
      multiply(translation([hook, top, -D + 12]), rotationZ(turn)),
      () => {
        for (let fold = 0; fold < 4; fold++) {
          const near = fold % 2 === 0;
          const from = way * fold * 19;
          addBox(
            mesh,
            [Math.min(from, from + way * 19), y0 - 65 - top, near ? 2 : 0],
            [Math.max(from, from + way * 19), 0, near ? 13 : 8],
            linen(near ? [0.84, 0.37, 0.22] : [0.7, 0.29, 0.18]),
          );
        }
      },
    );
  }

  // The framed coastal-lighthouse painting hanging on the left wall above the
  // bed; it slips crooked on its nail as decay progresses.
  withTransform(
    mesh,
    multiply(
      translation(NAIL),
      rotationX(radians(13) * smoothstep(0.3, 1, decay)),
    ),
    () => {
      addBox(mesh, [0, -225, -142], [12, -15, 142], WALNUT);
      addBox(mesh, [10, -214, -130], [13.5, -26, 130], AGED_BRASS);
      addQuad(
        mesh,
        [14.2, -206, 122],
        [14.2, -206, -122],
        [14.2, -34, -122],
        [14.2, -34, 122],
        { color: WHITE, material: MATERIAL.picture },
        true,
      );
    },
  );

  // Flyers pushed in under the right-hand door, skidding across the floor.
  const paper = mark([0.9, 0.87, 0.78]);
  const print = mark([0.3, 0.28, 0.26]);
  leaflets.slice(0, LEAFLETS_MOST).forEach((color, i) => {
    const [sx, sz, baseDeg] = LEAFLET_SPOTS[i % LEAFLET_SPOTS.length];
    const secondLayer = i >= LEAFLET_SPOTS.length;
    const at: Vec3 = [
      sx + (secondLayer ? (random(i + 81) - 0.5) * 24 : 0),
      secondLayer ? 5.6 : 2.2,
      sz + (secondLayer ? (random(i + 82) - 0.5) * 24 : 0),
    ];
    const turn = radians(
      baseDeg + (secondLayer ? (random(i + 80) - 0.5) * 34 : 0),
    );
    const place = leafletInFlight(at, turn, flights[i] ?? 1, i);
    const strips: readonly (readonly [number, Paint])[] = [
      [-46, paper],
      [-34, print],
      [-28, paper],
      [-20, print],
      [-14, paper],
      [-4, mark(color)],
      [38, paper],
      [46, paper],
    ];
    withTransform(mesh, place, () => {
      for (let strip = 0; strip < strips.length - 1; strip++) {
        const [x0s, paint] = strips[strip];
        const x1s = strips[strip + 1][0];
        addQuad(
          mesh,
          [x0s, 0, 32],
          [x1s, 0, 32],
          [x1s, 0, -32],
          [x0s, 0, -32],
          paint,
        );
      }
    });
  });

  // The panelled timber front door is pushed a little further open by
  // every flyer that comes in under it.
  const doorWidth = DOOR.z1 - DOOR.z0;
  const ajar = radians(9) * state.doorStep;
  withTransform(mesh, multiply(translation(HINGE), rotationY(ajar)), () => {
    const panel = wood([0.36, 0.24, 0.15]);
    addBox(mesh, [-14, 0, -doorWidth], [0, DOOR.height, 0], WALNUT);
    // Brass kickplate along the bottom + two recessed timber panels.
    addBox(mesh, [-16, 4, -doorWidth + 12], [-13, 56, -12], AGED_BRASS);
    addBox(mesh, [-16, 94, -doorWidth + 46], [-13, 365, -46], panel);
    addBox(mesh, [-16, 430, -doorWidth + 46], [-13, 735, -46], panel);
    // Brass escutcheon plate & doorknob.
    addBox(
      mesh,
      [-17, 362, -doorWidth + 24],
      [-13, 426, -doorWidth + 48],
      AGED_BRASS,
    );
    addEllipsoid(mesh, [-26, 396, -doorWidth + 36], [10, 10, 10], AGED_BRASS);
  });

  // A camera fixed beneath the crossarms of a telephone pole.
  {
    const steel = iron([0.14, 0.13, 0.17]);
    const body = plain([0.58, 0.56, 0.52]);
    const lens = plain([0.035, 0.038, 0.065]);
    const timber = wood([0.17, 0.1, 0.095]);
    const { poleBase, poleHeight, headAt } = CAMERA_POLE;
    const [x, y, z] = poleBase;
    addDrum(mesh, poleBase, poleHeight, 12, 9, timber);
    for (const offset of [26, 68]) {
      const arm = y + poleHeight - offset;
      addBox(mesh, [x - 55, arm - 6, z - 8], [x + 55, arm + 5, z + 8], timber);
      for (const side of [-1, 1]) {
        const end = x + side * 43;
        addBox(
          mesh,
          [end - 5, arm + 5, z - 5],
          [end + 5, arm + 17, z + 5],
          steel,
        );
        addTube(
          mesh,
          [
            [x, arm - 34, z],
            [end, arm, z],
          ],
          [3, 3],
          steel,
          4,
        );
        const wire: Vec3[] = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          wire.push([
            end - 620 * t,
            arm + 13 - 60 * t - (side === 1 ? 145 : 260) * t * (1 - t),
            z - 80 * t,
          ]);
        }
        addTube(
          mesh,
          wire,
          wire.map(() => 1.65),
          steel,
          4,
        );
      }
    }
    addBox(
      mesh,
      [headAt[0] - 6, headAt[1] - 7, poleBase[2] - 7],
      [poleBase[0] + 6, headAt[1] + 7, poleBase[2] + 7],
      steel,
    );
    addBox(
      mesh,
      [headAt[0] - 6, headAt[1] - 6, poleBase[2]],
      [headAt[0] + 6, headAt[1] + 6, headAt[2]],
      steel,
    );

    const track = smoothstep(0, 6, videos);
    const camYaw = radians(lerp(-24, 19, track));
    const camPitch = radians(lerp(16, 5.4, track));
    withTransform(
      mesh,
      multiply(
        translation(headAt),
        multiply(rotationY(camYaw), rotationX(camPitch)),
      ),
      () => {
        // Weatherproof case with a sun hood and an inset glass lens.
        addBox(mesh, [-20, -15, -35], [20, 14, 21], body);
        addBox(mesh, [-22, 13, -37], [22, 18, 34], plain([0.78, 0.73, 0.63]));
        addBox(mesh, [-17, -12, 21], [17, 12, 23], steel);
        withTransform(
          mesh,
          multiply(translation([-2, 0, 22]), rotationX(Math.PI / 2)),
          () => {
            addDrum(mesh, [0, 0, 0], 6, 12, 10, lens, iron([0.36, 0.38, 0.42]));
            addDrum(mesh, [0, 6, 0], 1, 8, 8, lens);
          },
        );
        if (track > 0)
          addBox(mesh, [10, 4, 23], [15, 9, 24], {
            color: [1.35, 0.16, 0.08],
            material: MATERIAL.led,
            extra: [0, 0],
          });
      },
    );
  }

  buildStoryProps(mesh, state);
}

/** What the storyboard adds to the room as the push goes on. */
function buildStoryProps(mesh: Mesh, state: PropsState): void {
  // A brass balance scale on the side table, level at the start: the side
  // you held longer sinks.
  {
    const metal = AGED_BRASS;
    const [sx, sy, sz] = SCALE_AT;
    addBox(mesh, [sx - 22, sy, sz - 16], [sx + 22, sy + 6, sz + 16], WALNUT);
    addBox(mesh, [sx - 4, sy + 6, sz - 4], [sx + 4, sy + 130, sz + 4], metal);
    const tilt = radians(SCALE_TILT_DEG) * (state.scale ?? 0);
    withTransform(
      mesh,
      multiply(translation([sx, sy + 130, sz]), rotationZ(-tilt)),
      () => {
        addBox(mesh, [-82, -3, -3], [82, 3, 3], metal);
        for (const end of [-78, 78]) {
          // The pans hang straight down whatever the beam does.
          withTransform(
            mesh,
            multiply(translation([end, 0, 0]), rotationZ(tilt)),
            () => {
              addBox(mesh, [-1.5, -60, -1.5], [1.5, 0, 1.5], metal);
              addDrum(mesh, [0, -66, 0], 6, 30, 24, metal);
            },
          );
        }
      },
    );
  }

  // A pair of small reflections in the dark between the trees.
  if (state.eyes) {
    const glint: Paint = {
      color: [0.77, 0.67, 0.48],
      material: MATERIAL.led,
      extra: [0, 0],
    };
    for (const x of [-739, -722])
      addEllipsoid(mesh, [x, 558, -D - 180], [3.3, 1.9, 1.5], glint);
  }

  // Figures gather outside the window: the bots.
  if (state.figures > 0) {
    const shade = plain([0.01, 0.012, 0.02]);
    for (let i = 0; i < state.figures; i++) {
      const x = WINDOW.x0 - 40 + i * 62 + (random(i + 300) - 0.5) * 24;
      const z = -D - 180 - random(i + 301) * 140;
      const tall = 300 + random(i + 302) * 70;
      addBox(mesh, [x - 22, 120, z - 12], [x + 22, 120 + tall, z + 12], shade);
      addEllipsoid(mesh, [x, 120 + tall + 22, z], [18, 22, 16], shade);
    }
  }

  // Padlocks hung down the left side of the window frame: in fast, out slow.
  if (state.locks > 0) {
    const body = brass([0.7, 0.54, 0.22]);
    const shackle = iron([0.5, 0.5, 0.52]);
    for (let i = 0; i < state.locks; i++) {
      const x = WINDOW.x0 + 26;
      const y = WINDOW.y1 - 30 - i * 40;
      const z = -D + 24;
      addBox(mesh, [x - 11, y - 22, z - 4], [x + 11, y, z + 4], body);
      addBox(mesh, [x - 9, y, z - 1.5], [x - 6, y + 14, z + 1.5], shackle);
      addBox(mesh, [x + 6, y, z - 1.5], [x + 9, y + 14, z + 1.5], shackle);
      addBox(mesh, [x - 9, y + 12, z - 1.5], [x + 9, y + 16, z + 1.5], shackle);
    }
  }

  // A candle on the shelf that burns down as you scroll, and is out when
  // the run ends. Its flame holds still.
  {
    const [cx, cy, cz] = CANDLE;
    const wax = 5 + 41 * state.candle;
    addDrum(mesh, [cx, cy, cz], wax, 9, 9, plain([0.9, 0.84, 0.68]));
    if (state.candle > 0) {
      addEllipsoid(mesh, candleFlame(state.candle), [4.5, 10, 4.5], {
        color: [2.2, 1.4, 0.45],
        material: MATERIAL.led,
        extra: [0, 0],
      });
    } else {
      addBox(
        mesh,
        [cx - 0.8, cy + wax, cz - 0.8],
        [cx + 0.8, cy + wax + 5, cz + 0.8],
        plain([0.05, 0.04, 0.04]),
      );
    }
  }
}
