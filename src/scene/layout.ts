import { radians, type Vec3 } from "./math";

/* Where things are in the hut. Everything is measured from the middle of the
   floor: right is +x, up is +y, and +z is behind you. One unit is about
   2.3 mm (the phone is 64 tall), so the hut is about 4.4 m wide by 3.9 m deep. */

/** Half the hut's width (x) and depth (z). */
export const HALF_WIDTH = 960;
export const HALF_DEPTH = 850;
/** Where the walls stop and the roof starts, and the top of the roof. */
export const EAVE = 900;
export const RIDGE = 1350;

/** Your eyes: sunk into the red couch, angled slightly toward the room so
    the window, wall shelf, clock, and CRT television all sit in view around
    the phone while the hearth glows on your left and the door sits right. */
export const EYE: Vec3 = [-20, 455, 310];

/** The window, in the wall in front of you: left, bottom, right, top. */
export const WINDOW = { x0: -690, y0: 345, x1: -335, y1: 695 } as const;
/** How thick the wall is where the window cuts through it. */
export const WALL_THICKNESS = 34;

/** The phone, in units, and the height it is laid out at on the page. */
export const PHONE = {
  width: (64 * 9) / 19.5,
  height: 64,
  depth: 3.4,
} as const;
export const PHONE_PIXELS = 760;
/** The radius of its corners, and how much of its rim the hut draws: the
    rest of the phone is the real one on the page, seen through a hole. */
export const PHONE_CORNER = (64 * 48) / PHONE_PIXELS;
export const PHONE_RIM = (64 * 5) / PHONE_PIXELS;
/** How far from your eyes you hold it. */
export const ARM = 74;
/** Degrees below eye level you hold it, and where your hand drops to once
    you look up. */
export const HOLD_DEG = 20.5;
export const REST_DEG = 50;

/** How far the picture plane is from your eyes, in half picture heights.
    Top to bottom you see about 64 degrees, whatever the size of the page. */
export const FOCAL = 1.6;

/** Where the tally starts on the wall in front of you: the first group's
    top left, beside the clock and above the CRT television so you catch it
    growing without looking up. The first `row` groups sit side by side,
    `gap` apart; later ones spread round the room. */
export const TALLY = { x: 350, y: 722, gap: 72, row: 3 } as const;

/** The cast-iron wood stove / heater on its brick-and-slate hearth along the
    left wall: well clear of the TV and curtains, facing inward toward the
    couch, rug, and bed. */
export const STOVE: Vec3 = [-825, 0, -480];
export const STOVE_YAW = radians(66);

/** The middle of the clock, on the front wall above the TV and right of the
    shelf so its hands stay readable over your phone. */
export const CLOCK: Vec3 = [245, 650, -HALF_DEPTH];

/** The door opening along the right wall (front-right entryway). */
export const DOOR = { z0: -470, z1: -120, height: 800 } as const;

/** A box from its lowest corner to its highest. */
export type Box = readonly [Vec3, Vec3];

/** The mid-century writing desk beneath the window, holding the potted plant. */
export const WINDOW_TABLE = {
  at: [-515, 0, -685] as Vec3,
  yaw: radians(10),
  width: 256,
  depth: 148,
  height: 292,
} as const;

/** The low coffee table in front of the couch, turned slightly off-axis. */
export const COFFEE_TABLE = {
  at: [55, 0, -175] as Vec3,
  yaw: radians(-7),
  width: 236,
  depth: 136,
  height: 168,
} as const;

/** The red three-seater you are sitting on, slightly angled off the grid.
    Its middle (x = 0 in its own space) is right under your eyes. */
export const COUCH = {
  at: [-21, 0, 338] as Vec3,
  yaw: radians(-3),
} as const;

/** The timber cabin bed tucked into the warm back-left sleeping nook, with
    its headboard against a built-in back-wall shelf. */
export const BED = {
  x0: -948,
  x1: -468,
  z0: -65,
  z1: 755,
  mattressTop: 224,
} as const;

/** Where a piece of furniture that moves stands: its middle on the floor
    and how far it is turned. */
export type Pose = { at: Vec3; yaw: number };

/** The wooden credenza and CRT television. It starts in the corner to the
    right of your phone, turned toward the couch, and every step of the push
    shoves it closer, until it stands at your knees. Each pose is the share
    of the way it has come, where it stands then, and how far it is turned. */
const TV_PATH: readonly (readonly [number, number, number, number])[] = [
  [0, 355, -605, -22],
  [0.1, 350, -565, -22],
  [0.25, 335, -495, -23],
  [0.45, 305, -385, -25],
  [0.7, 280, -270, -28],
  [1, 255, -160, -32],
];

/** Where the TV stands when it has come `share` of the way (0 to 1). */
export function tvPoseAt(share: number): Pose {
  const t = Math.min(Math.max(share, 0), 1);
  let i = 1;
  while (i < TV_PATH.length - 1 && TV_PATH[i][0] < t) i += 1;
  const [s0, x0, z0, y0] = TV_PATH[i - 1];
  const [s1, x1, z1, y1] = TV_PATH[i];
  const k = (t - s0) / Math.max(s1 - s0, 1e-6);
  return {
    at: [x0 + (x1 - x0) * k, 0, z0 + (z1 - z0) * k],
    yaw: radians(y0 + (y1 - y0) * k),
  };
}

/** The coffee table makes room as the TV comes: by the end it has slid
    this far to the left and turned a little, out of the TV's way. */
const TABLE_SLIDE = 120;
const TABLE_TURN = 10;

/** Where the coffee table stands when the TV has come `share` of the way. */
export function tablePoseAt(share: number): Pose {
  const t = Math.min(Math.max(share, 0), 1);
  const [x, y, z] = COFFEE_TABLE.at;
  return {
    at: [x - TABLE_SLIDE * t, y, z],
    yaw: COFFEE_TABLE.yaw + radians(TABLE_TURN * t),
  };
}

/** The stand, cabinet, and CRT glass in the television's own local space
    (centered on where it stands, before it is turned). */
export const TV_STAND: Box = [
  [-165, 0, -82],
  [165, 212, 82],
];

export const TV_CABINET: Box = [
  [-145, 212, -76],
  [145, 462, 76],
];

export const TV_SCREEN = {
  x0: -126,
  y0: 248,
  x1: 82,
  y1: 424,
  z: 76.8,
} as const;

/** Just in front of the glass, in the TV's own space: its light comes from
    here. */
const TV_LOCAL_LIGHT: Vec3 = [
  (TV_SCREEN.x0 + TV_SCREEN.x1) / 2,
  (TV_SCREEN.y0 + TV_SCREEN.y1) / 2,
  TV_SCREEN.z + 24,
];

/** A point in a pose's own space, in the hut's. */
export function placeIn(pose: Pose, local: Vec3): Vec3 {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  return [
    pose.at[0] + local[0] * c + local[2] * s,
    pose.at[1] + local[1],
    pose.at[2] - local[0] * s + local[2] * c,
  ];
}

/** Where the CRT television casts its light from, in the hut. */
export function tvLightAt(pose: Pose): Vec3 {
  return placeIn(pose, TV_LOCAL_LIGHT);
}

/** Which way the TV's glass faces. */
export function tvFacing(pose: Pose): Vec3 {
  return [Math.sin(pose.yaw), 0, Math.cos(pose.yaw)];
}

/** The shadow boxes of the things that move, in their own space, and how
    much of each one counts: an upright box turned on the floor fills less
    of the square around it than the square does. */
const TV_SHADOWS: readonly Box[] = [TV_STAND, TV_CABINET];
const TABLE_SHADOWS: readonly Box[] = [
  // Its top, and the legs under it.
  [
    [-115, 148, -67],
    [115, 168, 67],
  ],
  [
    [-101, 0, -53],
    [101, 60, 53],
  ],
];

/** How many shadow boxes move. The shader has room for this many. */
export const MOVING_SHADOWS = TV_SHADOWS.length + TABLE_SHADOWS.length;

function shadowIn(pose: Pose, [min, max]: Box, fill: number): Box {
  const middle: Vec3 = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  const half: Vec3 = [
    ((max[0] - min[0]) / 2) * fill,
    (max[1] - min[1]) / 2,
    ((max[2] - min[2]) / 2) * fill,
  ];
  const at = placeIn(pose, middle);
  const c = Math.abs(Math.cos(pose.yaw));
  const s = Math.abs(Math.sin(pose.yaw));
  const hx = half[0] * c + half[2] * s;
  const hz = half[0] * s + half[2] * c;
  return [
    [at[0] - hx, at[1] - half[1], at[2] - hz],
    [at[0] + hx, at[1] + half[1], at[2] + hz],
  ];
}

/** The shadow boxes of the TV and the coffee table where they stand now. */
export function movingShadows(tv: Pose, table: Pose): Box[] {
  return [
    ...TV_SHADOWS.map((box) => shadowIn(tv, box, 0.85)),
    ...TABLE_SHADOWS.map((box) => shadowIn(table, box, 1)),
  ];
}

/** The surveillance pole outside the window: seen through the upper-right pane. */
export const CAMERA_POLE = {
  poleBase: [-475, 160, -1175] as Vec3,
  poleHeight: 490,
  headAt: [-520, 600, -1150] as Vec3,
} as const;

/** The big things in the hut that throw a shadow: hard edged and darker
    than real, on purpose, like the drawn shadows of an old game. The sun
    through the window is blocked by them, and each one darkens the floor
    right under it. The plants and small things don't. */
export const SHADOW_CASTERS: readonly Box[] = [
  // The mid-century desk under the window (tabletop + leg volume).
  [
    [-642, 266, -756],
    [-388, 292, -612],
  ],
  [
    [-625, 0, -740],
    [-405, 266, -628],
  ],
  // The ceramic planter pot on the window desk.
  [
    [-512, 292, -714],
    [-432, 354, -634],
  ],
  // Low vinyl sideboard beneath the front wall shelf.
  [
    [-220, 48, -846],
    [130, 228, -736],
  ],
  // The coffee table and the TV move, so their shadows are worked out
  // each frame: see movingShadows.
  // The cast-iron wood stove on its left-wall hearth.
  [
    [STOVE[0] - 92, 0, STOVE[2] - 92],
    [STOVE[0] + 92, 326, STOVE[2] + 92],
  ],
  // The board of the shelf on the front wall above your phone. The thin
  // iron brackets under it let the light by.
  [
    [-210, 518, -HALF_DEPTH],
    [150, 534, -HALF_DEPTH + 94],
  ],
  // The timber bed in the back-left sleeping nook.
  [
    [BED.x0, 52, BED.z0],
    [BED.x1, BED.mattressTop, BED.z1],
  ],
  [
    [BED.x0, 52, BED.z1 - 24],
    [BED.x1, 445, BED.z1 + 92],
  ],
  // The red couch you sit on.
  [
    [-340, 52, 165],
    [300, 360, 530],
  ],
  // The cabin kitchenette counter along the back-right wall.
  [
    [735, 0, 90],
    [956, 332, 680],
  ],
  // Entryway bench in the front-right corner: only its seat. Light gets
  // through the thin legs and the slatted rack under it.
  [
    [712, 170, -836],
    [942, 188, -692],
  ],
];
