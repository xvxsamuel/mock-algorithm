import type { NewsReport } from "../data/news";
import type { CaseFile } from "../data/politics";
import { buildBody } from "./body";
import { buildHand, handSkinPaint, type HandState } from "./hand";
import {
  buildCoffeeTable,
  buildGlass,
  buildHut,
  buildProps,
  buildTv,
  type PropsState,
} from "./hut";
import { createLandscape, sunsetTint } from "./landscape";
import {
  EAVE,
  EYE,
  FOCAL,
  HALF_DEPTH,
  HALF_WIDTH,
  PHONE,
  PHONE_CORNER,
  PHONE_RIM,
  SHADOW_CASTERS,
  STOVE,
  STOVE_YAW,
  WINDOW,
  movingShadows,
  tablePoseAt,
  tvFacing,
  tvLightAt,
  tvPoseAt,
  type Box,
  type Pose,
} from "./layout";
import {
  IDENTITY,
  clamp,
  invert,
  lerp,
  mix,
  multiply,
  normalize,
  perspective,
  rotationY,
  scale,
  scaling,
  smoothstep,
  sub,
  transformDirection,
  transformPoint,
  translation,
  type Mat4,
  type Vec3,
} from "./math";
import { clearMesh, createMesh, VERTEX_SIZE, type Mesh } from "./mesh";
import {
  DEPTH_FRAGMENT,
  HUT_FRAGMENTS,
  HUT_PROGRAMS,
  HUT_VERTEX,
  INK_FRAGMENT,
  MATERIAL,
  MATERIAL_PROGRAM,
  NOISE_LAYERS,
  SCREEN_FRAGMENT,
  SCREEN_VERTEX,
  SHADOW_BOXES,
  SHAFT_STEPS,
} from "./shaders";
import { daylightAt } from "./time";
import { addTitleHead, TITLE_FACE, TITLE_PHONE, titleShot } from "./title";
import {
  createTvScreen,
  TV_HEIGHT,
  TV_WIDTH,
  tvLightFor,
  type TvPush,
  type TvSessionBridge,
} from "./tvScreen";

/* Draws the hut with WebGL, in three steps: first the hut itself into a
   small picture off screen, then that picture inked in few colours (still
   small), and last the inked one onto the page in big pixels. Where the
   phone's screen is, the page is left see-through, so the real phone
   underneath shows.

   The hut itself is painted by a few programs, each with its own materials
   (see shaders.ts for why), after a small one has written how far away
   everything is.

   Nearly all the work is in the first two, so it is done once for each of
   the hut's pixels and never for each pixel of the page. */

/** The most pixels of the page drawn on, however big or sharp it is. */
const MAX_PIXELS = 2_200_000;
/** About how many rows the small picture has: well over an old console's,
    and still few enough to see its pixels. */
const ROWS = 720;
/** Nothing nearer or further than this is drawn. */
const NEAR = 6;
const FAR = 6000;
/** The way to the sun: up and far to the left, out through the window. Its
    light crosses the hut in front of the couch and lands on the rug. */
const BEAM_FROM = normalize([-0.82, 0.72, -0.58]);
const LOW_BEAM = normalize([-0.74, 0.29, -0.58]);
/** How strong the screen's light is. By day you do not notice it. */
const GLOW = 0.55;
/** The fire in the stove: where its light comes from, and its colour. */
const FIRE_AT: Vec3 = [
  STOVE[0] + Math.sin(STOVE_YAW) * 112,
  STOVE[1] + 145,
  STOVE[2] + Math.cos(STOVE_YAW) * 112,
];
const FIRE: Vec3 = [1.05, 0.56, 0.2];
/** The two colours a ruined hut ends up between: shadow and bone. */
const INK: Vec3 = [0.015, 0.02, 0.03];
const PAPER: Vec3 = [0.86, 0.8, 0.64];
/** How long a leaflet takes from under the door to the floor, and how long
    after the one before it the next one comes, in seconds. */
const LEAFLET_FLIGHT = 1.2;
const LEAFLET_GAP = 0.35;

/** The most steps a frame can be made easier to draw by (see HutFrame). */
export const COARSEST = 4;

/** How the page is cut into the hut's pixels. The page is drawn on `sharp`
    times as sharp as CSS counts, up to a limit, and each pixel of the hut
    covers a square of `cell` of those.

    For a graphics card that cannot keep up, `coarser` makes that less work.
    The first two steps make the hut's pixels bigger, which still looks
    crisp. The two after that draw on a less sharp page instead, with the
    hut's pixels about as big as at the second: softer to look at, so it
    comes last. */
function gridOf(width: number, height: number, coarser: number) {
  const step = clamp(Math.round(coarser), 0, COARSEST);
  const sharp = Math.min(
    window.devicePixelRatio,
    2,
    Math.sqrt(MAX_PIXELS / 2 ** Math.max(step - 2, 0) / (width * height)),
  );
  const cell =
    Math.max(2, Math.round((Math.min(width, height) / ROWS) * sharp)) +
    (step <= 2 ? step : COARSEST - step);
  return { sharp, cell };
}

/** How big one pixel of the hut is on a page of this size, in CSS pixels. */
export function hutPixel(width: number, height: number, coarser = 0): number {
  const { sharp, cell } = gridOf(width, height, coarser);
  return cell / sharp;
}

export type HutFrame = {
  gamma: number;
  /** The existing portrait on the seated player for the reverse shot. */
  titleHead: ArrayBuffer | null;
  /** The size of the picture on the page, in CSS pixels. */
  width: number;
  height: number;
  /** Turns the hut to where you look: from the hut's space to your eyes'. */
  view: Mat4;
  /** How far the middle of the view is moved sideways, in page widths:
      -0.25 puts it half way between the left edge and the middle. */
  shift: number;
  /** Where the phone is: from the phone's space to the hut's. */
  phone: Mat4;
  props: PropsState;
  hand: HandState;
  /** Smoothly eased hour driving daylight & sky, independent of local time. */
  dayHour: number;
  /** The sun's descent from the title through the end of the session. */
  sunset: number;
  /** The broadcast on the CRT TV. */
  report: NewsReport;
  /** The colour of the light from the phone's screen. */
  glow: Vec3;
  phoneMode: "feed" | "glass" | "recap";
  /** How the fire burns: 1 normal, 0 out. */
  fire: number;
  /** Opening bridge card on MirrorEnd ("YOUR SESSION USED N OF 4 TACTICS"). */
  sessionBridge?: TvSessionBridge | null;
  /** A CASE FILES card on the TV instead of the anchor, or null. */
  caseFile: CaseFile | null;
  casePip: readonly [number, number];
  /** Seconds since the page opened. At 0 the fire, the dust and the grain
      in the dark hold still. */
  time: number;
  /** How far the TV has come towards you, 0 (its corner) to 1 (your
      knees). The coffee table makes room as it comes. */
  tv: number;
  /** The push step the feed has reached, for the TV's headline card and
      its channel bug, or null before the push. */
  push: Omit<TvPush, "card"> | null;
  /** How many steps easier than usual the frame is made to draw, 0 to
      COARSEST: 0 unless the graphics card cannot keep up. */
  coarser?: number;
};

/** How long the TV shows a new push step as a full-screen card, in
    seconds. */
const PUSH_CARD_S = 4.5;

export type HutRenderer = {
  draw: (frame: HutFrame) => void;
  /** How long the graphics card takes over this frame, in milliseconds. It
      is drawn a few times and waited for, so this holds the page up: for
      once, while the hut loads, not for every frame. */
  cost: (frame: HutFrame) => number;
  /** Frees everything it made on the graphics card. */
  dispose: () => void;
};

export type HutLoader = {
  /**
   * Runs the next piece of setup. Returns true once setup has finished (either
   * with a renderer or after failing). Pass `blocking: true` to finish shaders
   * without polling parallel compilation across frames.
   */
  step: (blocking?: boolean) => boolean;
  /** How much of WebGL setup is done, from 0 to 1. */
  progress: () => number;
  /** The finished renderer once `step()` returns true, or null if WebGL failed. */
  renderer: () => HutRenderer | null;
  /** Frees any partial GPU resources if cancelled before finishing. */
  dispose: () => void;
};

/** A mesh on the graphics card. */
type Layer = {
  mesh: Mesh;
  shape: WebGLVertexArrayObject;
  vertices: WebGLBuffer;
  indices: WebGLBuffer;
  /** The mesh's triangles, sorted by the hut program that paints them. */
  sorted: Uint16Array;
  /** Where each program's triangles start in that list, and after the last
      program, where the list ends. */
  starts: Int32Array;
};

/** Where a corner's material is among its numbers (see mesh.ts). */
const MATERIAL_AT = 9;
/** While sorting: where each program's next triangle goes. */
const sortingTo = new Int32Array(HUT_PROGRAMS);

/** Sorts a mesh's triangles by the hut program that paints them, so each
    program can be handed its own in one go. A triangle is all of one
    material: the one its last corner carries, which is the one the graphics
    card goes by too. */
function sortForPrograms(layer: Layer): void {
  const { mesh, sorted, starts } = layer;
  const { vertices, indices, indexCount } = mesh;
  const programOf = (triangle: number): number =>
    MATERIAL_PROGRAM[
      Math.round(vertices[indices[triangle + 2] * VERTEX_SIZE + MATERIAL_AT])
    ] ?? 0;
  starts.fill(0);
  for (let i = 0; i < indexCount; i += 3) starts[programOf(i) + 1] += 3;
  for (let program = 0; program < HUT_PROGRAMS; program++) {
    starts[program + 1] += starts[program];
    sortingTo[program] = starts[program];
  }
  for (let i = 0; i < indexCount; i += 3) {
    const program = programOf(i);
    const to = sortingTo[program];
    sorted[to] = indices[i];
    sorted[to + 1] = indices[i + 1];
    sorted[to + 2] = indices[i + 2];
    sortingTo[program] = to + 3;
  }
}

/** The small pictures off screen: the one the hut is drawn into, and the
    one that is inked into. */
type Target = {
  width: number;
  height: number;
  drawn: WebGLFramebuffer;
  texture: WebGLTexture;
  depth: WebGLRenderbuffer;
  inkedInto: WebGLFramebuffer;
  inked: WebGLTexture;
};

type PendingProgram = {
  vertex: WebGLShader;
  fragment: WebGLShader;
  program: WebGLProgram;
};

/**
 * Starts compiling and linking a program without querying status, so drivers
 * with KHR_parallel_shader_compile can do the heavy work off the main thread.
 */
export function startProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): PendingProgram | null {
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (vertex === null || fragment === null || program === null) {
    if (vertex !== null) gl.deleteShader(vertex);
    if (fragment !== null) gl.deleteShader(fragment);
    if (program !== null) gl.deleteProgram(program);
    return null;
  }
  gl.shaderSource(vertex, vertexSource);
  gl.compileShader(vertex);
  gl.shaderSource(fragment, fragmentSource);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return { vertex, fragment, program };
}

function deletePendingProgram(
  gl: WebGL2RenderingContext,
  pending: PendingProgram,
): void {
  gl.deleteShader(pending.vertex);
  gl.deleteShader(pending.fragment);
  gl.deleteProgram(pending.program);
}

export function finishProgram(
  gl: WebGL2RenderingContext,
  pending: PendingProgram,
): WebGLProgram | null {
  const { vertex, fragment, program } = pending;
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS) === true;
  if (!linked) {
    if (gl.getShaderParameter(vertex, gl.COMPILE_STATUS) !== true) {
      console.error("Hut shader:", gl.getShaderInfoLog(vertex));
    }
    if (gl.getShaderParameter(fragment, gl.COMPILE_STATUS) !== true) {
      console.error("Hut shader:", gl.getShaderInfoLog(fragment));
    }
    console.error("Hut shader:", gl.getProgramInfoLog(program));
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteProgram(program);
    return null;
  }
  // The program keeps what it needs of them.
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
}

type Inputs = ReturnType<typeof inputsOf>;

/** Sets a program's numbers by name. The program has to be in use. */
function inputsOf(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const places = new Map<string, WebGLUniformLocation | null>();
  const matrix = new Float32Array(16);
  function at(name: string): WebGLUniformLocation | null {
    let place = places.get(name);
    if (place === undefined) {
      place = gl.getUniformLocation(program, name);
      places.set(name, place);
    }
    return place;
  }
  return {
    int: (name: string, value: number) => gl.uniform1i(at(name), value),
    number: (name: string, value: number) => gl.uniform1f(at(name), value),
    pair: (name: string, x: number, y: number) => gl.uniform2f(at(name), x, y),
    vector: (name: string, v: Vec3) => gl.uniform3f(at(name), v[0], v[1], v[2]),
    four: (name: string, x: number, y: number, z: number, w: number) =>
      gl.uniform4f(at(name), x, y, z, w),
    matrix: (name: string, m: Mat4) => {
      matrix.set(m);
      gl.uniformMatrix4fv(at(name), false, matrix);
    },
  };
}

/** Puts a mesh on the graphics card. One that will be rebuilt gets room for
    all it can hold. */
function createLayer(
  gl: WebGL2RenderingContext,
  mesh: Mesh,
  rebuilt: boolean,
): Layer | null {
  const shape = gl.createVertexArray();
  const vertices = gl.createBuffer();
  const indices = gl.createBuffer();
  if (shape === null || vertices === null || indices === null) return null;
  const layer: Layer = {
    mesh,
    shape,
    vertices,
    indices,
    sorted: new Uint16Array(rebuilt ? mesh.indices.length : mesh.indexCount),
    starts: new Int32Array(HUT_PROGRAMS + 1),
  };
  gl.bindVertexArray(shape);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  if (rebuilt) {
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices.byteLength, gl.DYNAMIC_DRAW);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      mesh.indices.byteLength,
      gl.DYNAMIC_DRAW,
    );
  } else {
    sortForPrograms(layer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      mesh.vertices.subarray(0, mesh.vertexCount * VERTEX_SIZE),
      gl.STATIC_DRAW,
    );
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, layer.sorted, gl.STATIC_DRAW);
  }
  // The parts of a corner, in the order mesh.ts writes them.
  const stride = VERTEX_SIZE * 4;
  const parts = [3, 3, 3, 1, 2];
  let offset = 0;
  parts.forEach((size, slot) => {
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset * 4);
    offset += size;
  });
  gl.bindVertexArray(null);
  return layer;
}

/** Sends a rebuilt mesh to the graphics card. */
function refresh(gl: WebGL2RenderingContext, layer: Layer): void {
  const { mesh } = layer;
  gl.bindVertexArray(layer.shape);
  gl.bindBuffer(gl.ARRAY_BUFFER, layer.vertices);
  gl.bufferSubData(
    gl.ARRAY_BUFFER,
    0,
    mesh.vertices,
    0,
    mesh.vertexCount * VERTEX_SIZE,
  );
  sortForPrograms(layer);
  gl.bufferSubData(
    gl.ELEMENT_ARRAY_BUFFER,
    0,
    layer.sorted,
    0,
    mesh.indexCount,
  );
}

/** Draws all of a layer. */
function drawLayer(gl: WebGL2RenderingContext, layer: Layer): void {
  gl.bindVertexArray(layer.shape);
  gl.drawElements(gl.TRIANGLES, layer.mesh.indexCount, gl.UNSIGNED_SHORT, 0);
}

/** Draws the triangles of a layer that one hut program paints. */
function drawPart(
  gl: WebGL2RenderingContext,
  layer: Layer,
  program: number,
): void {
  const from = layer.starts[program];
  const count = layer.starts[program + 1] - from;
  if (count === 0) return;
  gl.bindVertexArray(layer.shape);
  // Each index is two bytes long.
  gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, from * 2);
}

function deleteLayer(gl: WebGL2RenderingContext, layer: Layer): void {
  gl.deleteVertexArray(layer.shape);
  gl.deleteBuffer(layer.vertices);
  gl.deleteBuffer(layer.indices);
}

function createTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
): Target | null {
  const drawn = gl.createFramebuffer();
  const texture = gl.createTexture();
  const depth = gl.createRenderbuffer();
  const inkedInto = gl.createFramebuffer();
  const inked = gl.createTexture();
  if (
    drawn === null ||
    texture === null ||
    depth === null ||
    inkedInto === null ||
    inked === null
  ) {
    return null;
  }
  // Their pixels are shown as they are: hard squares, nothing smoothed.
  for (const picture of [texture, inked]) {
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, drawn);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    texture,
    0,
  );
  gl.framebufferRenderbuffer(
    gl.FRAMEBUFFER,
    gl.DEPTH_ATTACHMENT,
    gl.RENDERBUFFER,
    depth,
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, inkedInto);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    inked,
    0,
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { width, height, drawn, texture, depth, inkedInto, inked };
}

function deleteTarget(gl: WebGL2RenderingContext, target: Target): void {
  gl.deleteFramebuffer(target.drawn);
  gl.deleteTexture(target.texture);
  gl.deleteRenderbuffer(target.depth);
  gl.deleteFramebuffer(target.inkedInto);
  gl.deleteTexture(target.inked);
}

type TvQuad = {
  origin: Vec3;
  right: Vec3;
  up: Vec3;
};

/**
 * Extracts the world-space CRT glass rectangle directly from the built hut
 * mesh so full-resolution TV sampling stays locked to the screen regardless
 * of where or at what angle the television sits in the room.
 */
function extractTvQuad(mesh: Mesh): TvQuad {
  let bl: Vec3 | null = null;
  let br: Vec3 | null = null;
  let tl: Vec3 | null = null;
  const v = mesh.vertices;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const at = i * VERTEX_SIZE;
    if (Math.round(v[at + 9]) !== MATERIAL.tv) continue;
    const p: Vec3 = [v[at], v[at + 1], v[at + 2]];
    const mu = v[at + 10];
    const mv = v[at + 11];
    if (mu < 0.5 && mv < 0.5) bl = p;
    else if (mu > 0.5 && mv < 0.5) br = p;
    else if (mu < 0.5 && mv > 0.5) tl = p;
  }
  if (bl !== null && br !== null && tl !== null) {
    return { origin: bl, right: sub(br, bl), up: sub(tl, bl) };
  }
  return { origin: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] };
}

type RendererResources = {
  /** Writes how far away everything in the hut is. */
  depthProgram: WebGLProgram;
  /** Paint the hut, each its own materials. */
  hutPrograms: WebGLProgram[];
  inkProgram: WebGLProgram;
  screenProgram: WebGLProgram;
  hut: Layer;
  glass: Layer;
  props: Layer;
  hand: Layer;
  body: Layer;
  tv: Layer;
  table: Layer;
  nothing: WebGLVertexArrayObject;
  tvScreen: ReturnType<typeof createTvScreen>;
  tvTexture: WebGLTexture;
  /** The glass in the TV's own space. */
  tvQuad: TvQuad;
};

/** From a moving thing's own space to the hut's. */
function poseMatrix(pose: Pose): Mat4 {
  return multiply(translation(pose.at), rotationY(pose.yaw));
}

/** What a shadow box covers seen from above: its lowest x and z, then its
    highest. A thing standing close to a wall shades all the way to it, so
    no thin lit strip shows between them. */
function footprintOf([min, max]: Box): [number, number, number, number] {
  const toWall = (low: number, high: number, half: number) =>
    [
      low <= -half + 40 ? -half - 10 : low,
      high >= half - 40 ? half + 10 : high,
    ] as const;
  const [x0, x1] = toWall(min[0], max[0], HALF_WIDTH);
  const [z0, z1] = toWall(min[2], max[2], HALF_DEPTH);
  return [x0, z0, x1, z1];
}

/** The TV's glass where the TV stands now. */
function placeQuad(quad: TvQuad, model: Mat4): TvQuad {
  return {
    origin: transformPoint(model, quad.origin),
    right: transformDirection(model, quad.right),
    up: transformDirection(model, quad.up),
  };
}

function createRendererHandle(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  resources: RendererResources,
): HutRenderer {
  const {
    depthProgram,
    hutPrograms,
    inkProgram,
    screenProgram,
    hut,
    glass,
    props,
    hand,
    body,
    tv,
    table,
    nothing,
    tvScreen,
    tvTexture,
    tvQuad: tvLocalQuad,
  } = resources;
  // Reuse the title's sky, mountains and lake through the window.
  const landscape = gl.createTexture();
  const paintLandscape = createLandscape();
  let painted = false;
  if (landscape) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, landscape);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.activeTexture(gl.TEXTURE0);
  }
  const depthInputs = inputsOf(gl, depthProgram);
  const painters = hutPrograms.map((program) => ({
    program,
    inputs: inputsOf(gl, program),
    casterMinAt: gl.getUniformLocation(program, "uCasterMin"),
    casterMaxAt: gl.getUniformLocation(program, "uCasterMax"),
    casterFootAt: gl.getUniformLocation(program, "uCasterFoot"),
  }));
  const inkInputs = inputsOf(gl, inkProgram);
  const screenInputs = inputsOf(gl, screenProgram);
  // Every shadow box as the hut programs take them: the ones that stand
  // still, written here once, and after them the ones that move.
  const casterMin = new Float32Array(SHADOW_BOXES * 3);
  const casterMax = new Float32Array(SHADOW_BOXES * 3);
  const casterFoot = new Float32Array(SHADOW_BOXES * 4);
  const setCaster = (i: number, box: Box): void => {
    casterMin.set(box[0], i * 3);
    casterMax.set(box[1], i * 3);
    casterFoot.set(footprintOf(box), i * 4);
  };
  SHADOW_CASTERS.forEach((box, i) => setCaster(i, box));

  let target: Target | null = null;
  // What the rebuilt meshes were last built for.
  let propsKey = "";
  let handKey = "";
  let bodyKey = "";
  let lastReport = "";
  let lastCase = "";
  let reportChangedAt = -10;
  let lastTvDraw = -10;
  let lastFrameTime = -1;
  let currentTvLight: Vec3 | null = null;
  let currentSeverity = 0;
  // The push step on the TV, and when (on the real clock) its card went up.
  let lastPushStep = -1;
  let pushCardAt = -1e9;
  let pushCardShown = false;
  // When each leaflet started on its way in under the door, in seconds.
  const leafletPushedAt: number[] = [];
  let leafletsSeen = -1;

  const draw = (frame: HutFrame): void => {
    if (gl.isContextLost()) return;
    if (frame.width < 1 || frame.height < 1) return;

    // The hut is a much smaller picture than the page it is drawn on.
    const { sharp, cell } = gridOf(
      frame.width,
      frame.height,
      frame.coarser ?? 0,
    );
    const pageWidth = Math.max(1, Math.round(frame.width * sharp));
    const pageHeight = Math.max(1, Math.round(frame.height * sharp));
    const width = Math.ceil(pageWidth / cell);
    const height = Math.ceil(pageHeight / cell);
    if (canvas.width !== pageWidth || canvas.height !== pageHeight) {
      canvas.width = pageWidth;
      canvas.height = pageHeight;
    }
    if (target === null || target.width !== width || target.height !== height) {
      if (target !== null) deleteTarget(gl, target);
      target = createTarget(gl, width, height);
      if (target === null) return;
    }

    const { decay, clockSeconds, tally, leaflets } = frame.props;
    // New leaflets fly in one after another; the ones there when the hut
    // first opens, and all of them while it holds still, are already down.
    if (leafletsSeen < 0 || frame.time === 0) {
      leafletPushedAt.length = 0;
      for (let i = 0; i < leaflets.length; i++) leafletPushedAt.push(-1e9);
    } else if (leaflets.length < leafletPushedAt.length) {
      leafletPushedAt.length = leaflets.length;
    } else {
      while (leafletPushedAt.length < leaflets.length) {
        const previous = leafletPushedAt[leafletPushedAt.length - 1] ?? -1e9;
        leafletPushedAt.push(Math.max(frame.time, previous + LEAFLET_GAP));
      }
    }
    leafletsSeen = leaflets.length;
    const flights = leafletPushedAt.map((pushedAt) =>
      clamp((frame.time - pushedAt) / LEAFLET_FLIGHT, 0, 1),
    );
    const p = frame.props;
    const nextProps = [
      tally.map((red) => (red ? 1 : 0)).join(""),
      clockSeconds,
      Math.round(decay * 250),
      Math.round(p.doorStep * 90),
      Math.round(p.candle * 60),
      Math.round(p.tv * 60),
      p.scale === null ? "level" : Math.round(p.scale * 150),
      p.eyes,
      p.figures,
      p.locks,
      leaflets.join(),
      flights.map((flight) => Math.round(flight * 120)).join(),
    ].join(" ");
    if (nextProps !== propsKey) {
      propsKey = nextProps;
      clearMesh(props.mesh);
      buildProps(props.mesh, frame.props, flights);
      refresh(gl, props);
    }
    const title = frame.titleHead
      ? titleShot(frame.width, frame.height, frame.time)
      : null;
    const phone = title ? TITLE_PHONE : frame.phone;
    const { turned, persona, press, tip } = frame.hand;
    const nextHand = `${persona ?? "none"} ${Math.round(turned * 400)} ${Math.round(press * 100)} ${Math.round(tip[0] * 4)} ${Math.round(tip[1] * 4)}`;
    if (nextHand !== handKey) {
      handKey = nextHand;
      clearMesh(hand.mesh);
      buildHand(hand.mesh, frame.hand);
      refresh(gl, hand);
    }
    const nextBody = title
      ? "title"
      : `${persona ?? "none"} ${Math.round(turned * 200)}`;
    if (nextBody !== bodyKey) {
      bodyKey = nextBody;
      clearMesh(body.mesh);
      const skin = handSkinPaint(persona, turned);
      buildBody(
        body.mesh,
        skin,
        persona,
        turned,
        title ? TITLE_PHONE : undefined,
      );
      if (frame.titleHead) addTitleHead(body.mesh, frame.titleHead, skin);
      refresh(gl, body);
    }

    const report = frame.report;
    if (report.id !== lastReport) {
      if (lastReport !== "") reportChangedAt = frame.time;
      lastReport = report.id;
    }
    const glitch = clamp(1 - (frame.time - reportChangedAt) / 0.35, 0, 1);
    // A new push step takes over the screen for a few seconds, with a burst
    // of static as it cuts in and again as it cuts back to the news.
    const clock = performance.now() / 1000;
    const pushStep = frame.push?.step ?? 0;
    if (pushStep !== lastPushStep) {
      if (lastPushStep >= 0 && pushStep > lastPushStep) {
        pushCardAt = clock;
        reportChangedAt = frame.time;
      }
      lastPushStep = pushStep;
    }
    const pushCard = frame.push !== null && clock - pushCardAt < PUSH_CARD_S;
    if (pushCard !== pushCardShown) {
      if (!pushCard) reportChangedAt = frame.time;
      pushCardShown = pushCard;
    }
    const caseKey = frame.caseFile?.place ?? "";
    if (caseKey !== lastCase) {
      lastCase = caseKey;
      reportChangedAt = frame.time;
    }
    if (lastTvDraw < 0 || glitch > 0 || frame.time - lastTvDraw >= 0.05) {
      lastTvDraw = frame.time;
      tvScreen.render({
        report,
        time: frame.time,
        glitch,
        decay,
        sessionBridge: frame.sessionBridge ?? null,
        caseFile: frame.caseFile,
        casePip: frame.casePip,
        push: frame.push === null ? null : { ...frame.push, card: pushCard },
      });
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tvTexture);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        tvScreen.canvas,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    // --- The hut, into the picture off screen ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.drawn);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    const light = daylightAt(title ? 23.2 : frame.dayHour);
    const painting = landscape && paintLandscape(frame.sunset);
    if (painting) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, landscape);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        painting,
      );
      painted = true;
    }
    const belowRidge = smoothstep(0.42, 0.77, frame.sunset);
    const beamFrom = normalize(
      mix(BEAM_FROM, LOW_BEAM, smoothstep(0, 0.72, frame.sunset)),
    );
    // The amber shaft turns peach with the sky. Leave moonlight alone.
    const coral =
      sunsetTint(frame.sunset) * (1 - belowRidge) * (1 - light.night);
    const [red, green, blue] = light.beam;
    const beam = scale(
      [red, green * (1 - 0.32 * coral), blue * (1 + 0.12 * coral)],
      1 - 0.8 * belowRidge * (1 - light.night),
    );
    const dt =
      lastFrameTime < 0 ? 0 : clamp(frame.time - lastFrameTime, 0, 0.1);
    lastFrameTime = frame.time;
    const moodEase = dt === 0 ? 1 : 1 - Math.exp(-dt * 0.9);
    const wantTvLight = tvLightFor(report, decay, light.night);
    currentTvLight =
      currentTvLight === null
        ? wantTvLight
        : mix(currentTvLight, wantTvLight, moodEase);
    currentSeverity =
      dt === 0
        ? report.severity
        : lerp(currentSeverity, report.severity, moodEase);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tvTexture);
    // The TV and the coffee table stand where the push has shoved them.
    const tvPose = tvPoseAt(frame.tv);
    const tablePose = tablePoseAt(frame.tv);
    const tvModel = poseMatrix(tvPose);
    const tableModel = poseMatrix(tablePose);
    const tvQuad = placeQuad(tvLocalQuad, tvModel);
    movingShadows(tvPose, tablePose).forEach((box, i) =>
      setCaster(SHADOW_CASTERS.length + i, box),
    );
    // The small picture's squares stick out past the right and top of the
    // page by part of a square. The view is fitted to the page, not to
    // them, so that the hole stays over the real phone.
    const fitX = pageWidth / (width * cell);
    const fitY = pageHeight / (height * cell);
    const camera = [
      translation([2 * (title?.shift ?? frame.shift), title?.lift ?? 0, 0]),
      translation([fitX - 1, fitY - 1, 0]),
      scaling(fitX, fitY, 1),
      perspective(title?.focal ?? FOCAL, pageWidth / pageHeight, NEAR, FAR),
      title?.view ?? frame.view,
    ].reduce(multiply);
    const tvAt = tvLightAt(tvPose);
    const tvFace = tvFacing(tvPose);
    const tvLight = title ? scale(currentTvLight, 0.12) : currentTvLight;
    // With no light coming through the window there is none in the air
    // either, and no steps are taken through it.
    const beamLit = beam.some((part) => part > 0);
    const windowAt: Vec3 = [
      (WINDOW.x0 + WINDOW.x1) / 2,
      (WINDOW.y0 + WINDOW.y1) / 2,
      -HALF_DEPTH,
    ];
    const phoneAt = transformPoint(phone, [0, 0, 0]);
    const phoneFacing = normalize(transformDirection(phone, [0, 0, 1]));
    const glow = title ? scale(title.tint, 1.65) : scale(frame.glow, GLOW);
    const gloom = smoothstep(0.2, 1, decay) * (0.35 + 0.65 * light.night);
    // The fire burns down as the hut goes. Its light only breathes, slowly:
    // no flicker across the walls.
    const flame = title ? 0.06 : clamp(frame.fire, 0, 1);
    const flicker = 1 + 0.02 * Math.sin(frame.time * 1.3);
    const fire = scale(FIRE, flame * flicker);
    // More dust hangs in the air as the hut goes. Moonlight shows less of it.
    const haze = lerp(0.0016, 0.002, decay) * lerp(1, 0.4, light.night);

    /** Tells one of the hut's programs all about this frame. The program
        has to be in use. */
    const describe = (painter: (typeof painters)[number]): void => {
      const { inputs } = painter;
      inputs.int("uTvScreen", 1);
      inputs.int("uLandscape", 2);
      inputs.int("uPainted", painted ? 1 : 0);
      inputs.vector("uTvAt", tvAt);
      inputs.vector("uTvFacing", tvFace);
      gl.uniform3fv(painter.casterMinAt, casterMin);
      gl.uniform3fv(painter.casterMaxAt, casterMax);
      gl.uniform4fv(painter.casterFootAt, casterFoot);
      inputs.int("uCasters", SHADOW_BOXES);
      inputs.int("uNoiseLayers", NOISE_LAYERS);
      inputs.int("uShaftSteps", beamLit && !title ? SHAFT_STEPS : 0);
      inputs.vector("uTvLight", tvLight);
      inputs.matrix("uCamera", camera);
      inputs.vector("uEye", title?.eye ?? EYE);
      inputs.int("uTitle", title ? 1 : 0);
      inputs.vector("uFace", TITLE_FACE);
      inputs.number("uDecay", decay);
      inputs.vector("uAmbient", light.ambient);
      inputs.vector("uSkyLight", light.skyLight);
      inputs.vector("uBeam", beam);
      inputs.vector("uBeamFrom", beamFrom);
      inputs.four("uWindow", WINDOW.x0, WINDOW.y0, WINDOW.x1, WINDOW.y1);
      inputs.vector("uWindowAt", windowAt);
      inputs.vector("uSkyTop", light.skyTop);
      inputs.vector("uSkyLow", light.skyLow);
      inputs.number("uNight", light.night);
      inputs.number("uLand", light.land);
      inputs.vector("uPhoneAt", phoneAt);
      inputs.vector("uPhoneFacing", phoneFacing);
      inputs.vector("uGlow", glow);
      inputs.four(
        "uPhoneSize",
        PHONE.width / 2,
        PHONE.height / 2,
        PHONE_CORNER,
        PHONE_RIM,
      );
      inputs.vector("uRoom", [HALF_WIDTH, EAVE, HALF_DEPTH]);
      inputs.number("uGloom", gloom);
      inputs.vector("uFireAt", FIRE_AT);
      inputs.vector("uFire", fire);
      inputs.number("uFlame", flame);
      inputs.number("uHaze", haze);
      inputs.number("uTime", frame.time);
    };

    // Everything solid, with the program in use. The hut's corners jump to
    // whole pixels. The hand's do not: the real phone moves smoothly, and
    // the hole has to stay on it.
    const drawSolids = (
      inputs: Inputs,
      drawOne: (layer: Layer) => void,
    ): void => {
      inputs.matrix("uModel", IDENTITY);
      inputs.pair("uSnap", width / 2, height / 2);
      inputs.number("uHeld", 0);
      drawOne(hut);
      drawOne(props);
      drawOne(body);
      inputs.matrix("uModel", tvModel);
      drawOne(tv);
      inputs.matrix("uModel", tableModel);
      drawOne(table);
      inputs.matrix("uModel", phone);
      inputs.pair("uSnap", 0, 0);
      inputs.number("uHeld", 1);
      drawOne(hand);
    };

    // Colouring one pixel of the hut is a lot of work, and most of the hut
    // is behind something else. So everything is drawn twice. First only
    // how far away it is, which is cheap, and a hair further than it is.
    // Then for real, each program painting its own materials: now whatever
    // is hidden fails the depth test before any of that work is done on it.
    gl.useProgram(depthProgram);
    depthInputs.matrix("uCamera", camera);
    depthInputs.four(
      "uPhoneSize",
      PHONE.width / 2,
      PHONE.height / 2,
      PHONE_CORNER,
      PHONE_RIM,
    );
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 4);
    drawSolids(depthInputs, (layer) => drawLayer(gl, layer));
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    painters.forEach((painter, program) => {
      gl.useProgram(painter.program);
      describe(painter);
      drawSolids(painter.inputs, (layer) => drawPart(gl, layer, program));
    });

    // The panes go on top of what is behind them, and hide nothing. The
    // program that paints glass already knows about this frame.
    const panes = painters[MATERIAL_PROGRAM[MATERIAL.glass]];
    if (panes !== undefined) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ZERO,
        gl.ONE,
      );
      gl.depthMask(false);
      gl.useProgram(panes.program);
      panes.inputs.matrix("uModel", IDENTITY);
      panes.inputs.pair("uSnap", width / 2, height / 2);
      panes.inputs.number("uHeld", 0);
      drawLayer(gl, glass);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // --- That picture, inked: still small, in few colours ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.inkedInto);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(inkProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    const gone = smoothstep(0.15, 1, decay);
    const mono =
      smoothstep(0.08, 1, frame.sunset) * 0.21 +
      smoothstep(0.3, 1, decay) * 0.34;
    const tick = Math.floor(frame.time * 5) % 1000;
    inkInputs.int("uScene", 0);
    // Enough shades that light and shadow fall off in small steps, not in
    // big flat clumps.
    inkInputs.number("uLevels", lerp(18, 10, gone));
    // Dots only near the edge between two steps at first, so that little
    // of the pattern slides over the hut as you look around. A ruined hut
    // is dotted all over, like a bad signal.
    inkInputs.number("uSpread", title ? 0.8 : lerp(0.4, 1, gone));
    inkInputs.number("uMono", mono);
    inkInputs.vector("uInk", INK);
    inkInputs.vector("uPaper", PAPER);
    inkInputs.number("uVignette", title ? 0.92 : lerp(0.44, 0.65, gone));
    inkInputs.number("uGrime", gone);
    // The dots keep their neat pattern while the hut is cosy. Later they
    // are knocked out of it, for a dirtier picture. They never move: dots
    // that jumped about made the dark walls flicker.
    inkInputs.number("uGrain", 0.3 * smoothstep(0.25, 1, decay));
    inkInputs.number(
      "uLift",
      frame.gamma * lerp(2, 1.35, smoothstep(0.3, 0.9, decay)),
    );
    inkInputs.number("uBloom", title ? 0.8 : lerp(0.48, 0.42, gone));
    inkInputs.number("uSeverity", currentSeverity);
    inkInputs.number("uNight", light.night);
    gl.bindVertexArray(nothing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- And that one in big pixels onto the page, with the TV's glass ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pageWidth, pageHeight);
    gl.useProgram(screenProgram);
    gl.bindTexture(gl.TEXTURE_2D, target.inked);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tvTexture);
    screenInputs.int("uInked", 0);
    screenInputs.int("uTvScreen", 1);
    screenInputs.matrix("uInvCamera", invert(camera));
    screenInputs.vector("uTvOrigin", tvQuad.origin);
    screenInputs.vector("uTvRight", tvQuad.right);
    screenInputs.vector("uTvUp", tvQuad.up);
    screenInputs.number("uCell", cell);
    screenInputs.number("uMono", mono);
    screenInputs.vector("uInk", INK);
    screenInputs.vector("uPaper", PAPER);
    screenInputs.number("uGrime", gone);
    screenInputs.number("uTick", tick);
    screenInputs.number("uScan", 0.09);
    screenInputs.int(
      "uPhoneMode",
      { feed: 0, glass: 1, recap: 2 }[frame.phoneMode],
    );
    screenInputs.number("uGlitch", glitch);
    screenInputs.number("uSeverity", currentSeverity);
    screenInputs.number("uNight", light.night);
    // The room's darkness itself (decay grows as its 1.6th power).
    screenInputs.number("uDark", decay ** (1 / 1.6));
    screenInputs.number("uTime", frame.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  };

  const cost = (frame: HutFrame): number => {
    const TIMES = 2;
    const pixel = new Uint8Array(4);
    const from = performance.now();
    for (let i = 0; i < TIMES; i++) draw(frame);
    // Asking for a pixel back waits until the card has drawn them all.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return (performance.now() - from) / TIMES;
  };

  const dispose = (): void => {
    for (const layer of [hut, glass, props, hand, body, tv, table]) {
      deleteLayer(gl, layer);
    }
    gl.deleteVertexArray(nothing);

    gl.deleteTexture(landscape);
    gl.deleteTexture(tvTexture);
    if (target !== null) deleteTarget(gl, target);
    gl.deleteProgram(depthProgram);
    for (const program of hutPrograms) gl.deleteProgram(program);
    gl.deleteProgram(inkProgram);
    gl.deleteProgram(screenProgram);
  };

  return { draw, cost, dispose };
}

/** A program on its way to the graphics card. */
type ProgramJob = {
  vertex: string;
  fragment: string;
  pending: PendingProgram | null;
  program: WebGLProgram | null;
};

function programJob(vertex: string, fragment: string): ProgramJob {
  return { vertex, fragment, pending: null, program: null };
}

/**
 * Sets the hut up on this canvas a piece at a time, so the loading screen can
 * move on after each piece and the page is never held up for long.
 *
 * Building the programs is by far the slowest piece. Where the browser can
 * build them off this thread (KHR_parallel_shader_compile), all of them are
 * started together and each is picked up when it is ready. Where it cannot,
 * they are built one for each step, so the page gets to draw between two.
 * They come last: nothing else has to wait behind them.
 */
export function createHutLoader(canvas: HTMLCanvasElement): HutLoader {
  let gl: WebGL2RenderingContext | null = null;
  let parallel: KHR_parallel_shader_compile | null = null;
  const screenJob = programJob(SCREEN_VERTEX, SCREEN_FRAGMENT);
  const inkJob = programJob(SCREEN_VERTEX, INK_FRAGMENT);
  const depthJob = programJob(HUT_VERTEX, DEPTH_FRAGMENT);
  const hutJobs = HUT_FRAGMENTS.map((fragment) =>
    programJob(HUT_VERTEX, fragment),
  );
  // The small ones first: without the browser's help they are built in
  // this order, and the loading screen moves soonest this way.
  const jobs = [screenJob, inkJob, depthJob, ...hutJobs];
  let programsStarted = false;
  let built = 0;
  let hut: Layer | null = null;
  let glass: Layer | null = null;
  let props: Layer | null = null;
  let hand: Layer | null = null;
  let body: Layer | null = null;
  let tv: Layer | null = null;
  let table: Layer | null = null;
  let nothing: WebGLVertexArrayObject | null = null;
  let tvScreen: ReturnType<typeof createTvScreen> | null = null;
  let tvTexture: WebGLTexture | null = null;
  let tvQuad: TvQuad | null = null;

  /** The pieces before the programs, and then one for each program. */
  const PIECES = 4 + jobs.length;
  let stage = 0;
  let currentProgress = 0;
  let done = false;
  let result: HutRenderer | null = null;

  const cleanupPartial = (): void => {
    if (gl === null) return;
    for (const job of jobs) {
      if (job.pending !== null) {
        deletePendingProgram(gl, job.pending);
        job.pending = null;
      }
      if (job.program !== null) {
        gl.deleteProgram(job.program);
        job.program = null;
      }
    }
    if (hut !== null) {
      deleteLayer(gl, hut);
      hut = null;
    }
    if (glass !== null) {
      deleteLayer(gl, glass);
      glass = null;
    }
    if (props !== null) {
      deleteLayer(gl, props);
      props = null;
    }
    if (hand !== null) {
      deleteLayer(gl, hand);
      hand = null;
    }
    if (body !== null) {
      deleteLayer(gl, body);
      body = null;
    }
    if (tv !== null) {
      deleteLayer(gl, tv);
      tv = null;
    }
    if (table !== null) {
      deleteLayer(gl, table);
      table = null;
    }
    if (nothing !== null) {
      gl.deleteVertexArray(nothing);
      nothing = null;
    }
    if (tvTexture !== null) {
      gl.deleteTexture(tvTexture);
      tvTexture = null;
    }
  };

  const fail = (): true => {
    cleanupPartial();
    currentProgress = 1;
    done = true;
    return true;
  };

  const step = (blocking = false): boolean => {
    if (done) return true;
    if (gl !== null && gl.isContextLost()) return fail();

    switch (stage) {
      case 0: {
        gl = canvas.getContext("webgl2", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
        });
        if (gl === null) return fail();
        parallel = gl.getExtension("KHR_parallel_shader_compile");
        currentProgress = 1 / PIECES;
        stage = 1;
        return false;
      }

      case 1: {
        if (gl === null) return fail();
        const hutMesh = createMesh(42000);
        buildHut(hutMesh);
        hut = createLayer(gl, hutMesh, false);
        const tvMesh = createMesh(6000);
        buildTv(tvMesh);
        tvQuad = extractTvQuad(tvMesh);
        tv = createLayer(gl, tvMesh, false);
        const tableMesh = createMesh(3000);
        buildCoffeeTable(tableMesh);
        table = createLayer(gl, tableMesh, false);
        if (hut === null || tv === null || table === null) return fail();
        currentProgress = 2 / PIECES;
        stage = 2;
        return false;
      }

      case 2: {
        if (gl === null) return fail();
        const glassMesh = createMesh(8);
        buildGlass(glassMesh);
        glass = createLayer(gl, glassMesh, false);
        props = createLayer(gl, createMesh(12000), true);
        // Smooth surfaces share vertices and need about six indices per
        // vertex. Leave room for both buffers, including all persona details.
        hand = createLayer(gl, createMesh(18000), true);
        body = createLayer(gl, createMesh(40000), true);
        if (
          glass === null ||
          props === null ||
          hand === null ||
          body === null
        ) {
          return fail();
        }
        currentProgress = 3 / PIECES;
        stage = 3;
        return false;
      }

      case 3: {
        if (gl === null) return fail();
        // The last two programs draw one triangle they make up themselves.
        nothing = gl.createVertexArray();
        tvScreen = createTvScreen();
        tvTexture = gl.createTexture();
        if (nothing === null || tvTexture === null) return fail();
        gl.bindTexture(gl.TEXTURE_2D, tvTexture);
        const tvMips = Math.floor(Math.log2(Math.max(TV_WIDTH, TV_HEIGHT))) + 1;
        gl.texStorage2D(gl.TEXTURE_2D, tvMips, gl.RGBA8, TV_WIDTH, TV_HEIGHT);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          gl.LINEAR_MIPMAP_LINEAR,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
        if (aniso !== null) {
          const maxAniso = Number(
            gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT),
          );
          if (Number.isFinite(maxAniso) && maxAniso > 1) {
            gl.texParameterf(
              gl.TEXTURE_2D,
              aniso.TEXTURE_MAX_ANISOTROPY_EXT,
              Math.min(4, maxAniso),
            );
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, null);
        currentProgress = 4 / PIECES;
        stage = 4;
        return false;
      }

      case 4: {
        if (
          gl === null ||
          hut === null ||
          glass === null ||
          props === null ||
          hand === null ||
          body === null ||
          tv === null ||
          table === null ||
          nothing === null ||
          tvScreen === null ||
          tvTexture === null ||
          tvQuad === null
        ) {
          return fail();
        }
        if (parallel !== null && !programsStarted) {
          for (const job of jobs) {
            job.pending = startProgram(gl, job.vertex, job.fragment);
            if (job.pending === null) return fail();
          }
          programsStarted = true;
          if (!blocking) return false;
        }
        for (const job of jobs) {
          if (job.program !== null) continue;
          if (job.pending === null) {
            job.pending = startProgram(gl, job.vertex, job.fragment);
            if (job.pending === null) return fail();
          } else if (
            !blocking &&
            parallel !== null &&
            gl.getProgramParameter(
              job.pending.program,
              parallel.COMPLETION_STATUS_KHR,
            ) === false
          ) {
            // Still being built. Look again next time.
            continue;
          }
          // Asking how it went waits for it, if it is not ready yet.
          const pending = job.pending;
          job.pending = null;
          job.program = finishProgram(gl, pending);
          if (job.program === null) return fail();
          built += 1;
          currentProgress = (4 + built) / PIECES;
          // That may have held the page up for a while: let it draw.
          if (!blocking && parallel === null) break;
        }
        if (built < jobs.length) return false;

        const hutPrograms: WebGLProgram[] = [];
        for (const job of hutJobs) {
          if (job.program !== null) hutPrograms.push(job.program);
        }
        if (
          screenJob.program === null ||
          inkJob.program === null ||
          depthJob.program === null ||
          hutPrograms.length !== hutJobs.length
        ) {
          return fail();
        }
        result = createRendererHandle(canvas, gl, {
          depthProgram: depthJob.program,
          hutPrograms,
          inkProgram: inkJob.program,
          screenProgram: screenJob.program,
          hut,
          glass,
          props,
          hand,
          body,
          tv,
          table,
          nothing,
          tvScreen,
          tvTexture,
          tvQuad,
        });
        currentProgress = 1;
        done = true;
        return true;
      }

      default:
        done = true;
        return true;
    }
  };

  return {
    step,
    progress: () => currentProgress,
    renderer: () => result,
    dispose: () => {
      if (result === null) cleanupPartial();
      done = true;
    },
  };
}

/**
 * Sets the hut up on this canvas synchronously. Null if the browser cannot do
 * it (no WebGL 2): the page then shows the phone on its own.
 */
export function createHutRenderer(
  canvas: HTMLCanvasElement,
): HutRenderer | null {
  const loader = createHutLoader(canvas);
  while (!loader.step(true)) {
    // Run every setup stage synchronously (e.g. after WebGL context restore).
  }
  return loader.renderer();
}
