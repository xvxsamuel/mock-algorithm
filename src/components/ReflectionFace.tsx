import type { ReflectionState } from "../algorithm/reflection";
import { personaOf } from "../algorithm/reflection";
import "./ReflectionFace.css";

type Point = readonly [number, number];

/* The Hermit: an old man, low-poly and flat-shaded, as he would look
   reflected in black glass with the TV's blue light on his right side.
   Points are on a 200 by 300 grid. Each face is three points and how
   light it is (0 dark to 1 lit). */
const P: Record<string, Point> = {
  top: [100, 40],
  crownL: [68, 48],
  crownR: [132, 48],
  sideL: [50, 76],
  sideR: [150, 76],
  templeL: [46, 112],
  templeR: [154, 112],
  earTopL: [35, 118],
  earLowL: [40, 160],
  earTopR: [165, 118],
  earLowR: [160, 160],
  foreL: [76, 84],
  fore: [100, 76],
  foreR: [124, 84],
  browOutL: [60, 112],
  browInL: [90, 106],
  bridge: [100, 112],
  browInR: [110, 106],
  browOutR: [140, 112],
  eyeOutL: [68, 124],
  eyeInL: [90, 122],
  eyeInR: [110, 122],
  eyeOutR: [132, 124],
  bagL: [80, 138],
  bagR: [120, 138],
  boneL: [60, 146],
  boneR: [140, 146],
  noseL: [93, 144],
  noseR: [107, 144],
  tip: [100, 160],
  nostrilL: [89, 162],
  nostrilR: [111, 162],
  cheekL: [52, 164],
  cheekR: [148, 164],
  stacheL: [80, 182],
  stache: [100, 172],
  stacheR: [120, 182],
  mouth: [100, 188],
  jawL: [58, 196],
  jawR: [142, 196],
  beardL: [66, 218],
  beardR: [134, 218],
  beardLowL: [82, 234],
  beardLowR: [118, 234],
  chin: [100, 244],
  neckL: [78, 236],
  neckR: [122, 236],
  neckLowL: [72, 270],
  neckLowR: [128, 270],
  shoulderL: [30, 278],
  shoulderR: [170, 278],
  edgeL: [8, 300],
  edgeR: [192, 300],
  collarL: [86, 288],
  collarR: [114, 288],
  collar: [100, 300],
};

type Face = readonly [string, string, string, number];

const SKIN: readonly Face[] = [
  // Scalp and forehead: bald on top, lit from the right.
  ["top", "crownL", "fore", 0.55],
  ["top", "fore", "crownR", 0.72],
  ["crownL", "sideL", "foreL", 0.38],
  ["crownL", "foreL", "fore", 0.5],
  ["crownR", "fore", "foreR", 0.66],
  ["crownR", "foreR", "sideR", 0.78],
  ["sideL", "templeL", "browOutL", 0.3],
  ["sideL", "browOutL", "foreL", 0.42],
  ["foreL", "browOutL", "browInL", 0.46],
  ["foreL", "browInL", "fore", 0.52],
  ["fore", "browInL", "bridge", 0.58],
  ["fore", "bridge", "browInR", 0.64],
  ["fore", "browInR", "foreR", 0.7],
  ["foreR", "browInR", "browOutR", 0.74],
  ["foreR", "browOutR", "sideR", 0.8],
  ["sideR", "browOutR", "templeR", 0.86],
  // Deep-set eyes under a heavy brow.
  ["browOutL", "eyeOutL", "browInL", 0.16],
  ["browInL", "eyeOutL", "eyeInL", 0.12],
  ["browInL", "eyeInL", "bridge", 0.24],
  ["bridge", "eyeInR", "browInR", 0.3],
  ["browInR", "eyeInR", "eyeOutR", 0.2],
  ["browInR", "eyeOutR", "browOutR", 0.34],
  // Bags under the eyes.
  ["eyeOutL", "bagL", "eyeInL", 0.3],
  ["eyeOutL", "boneL", "bagL", 0.4],
  ["eyeInR", "bagR", "eyeOutR", 0.48],
  ["bagR", "boneR", "eyeOutR", 0.6],
  // Temples and ears.
  ["templeL", "eyeOutL", "browOutL", 0.22],
  ["templeL", "boneL", "eyeOutL", 0.28],
  ["templeR", "browOutR", "eyeOutR", 0.62],
  ["templeR", "eyeOutR", "boneR", 0.7],
  ["templeL", "earTopL", "earLowL", 0.18],
  ["templeL", "earLowL", "cheekL", 0.24],
  ["templeR", "earLowR", "earTopR", 0.66],
  ["templeR", "cheekR", "earLowR", 0.58],
  // The nose: long, with a lit right side.
  ["bridge", "eyeInL", "noseL", 0.36],
  ["bridge", "noseL", "tip", 0.5],
  ["bridge", "tip", "noseR", 0.82],
  ["bridge", "noseR", "eyeInR", 0.7],
  ["noseL", "nostrilL", "tip", 0.3],
  ["noseR", "tip", "nostrilR", 0.64],
  // Cheeks, hollow under the bone.
  ["eyeInL", "bagL", "noseL", 0.34],
  ["bagL", "nostrilL", "noseL", 0.3],
  ["bagL", "boneL", "cheekL", 0.26],
  ["bagL", "cheekL", "nostrilL", 0.2],
  ["eyeInR", "noseR", "bagR", 0.6],
  ["bagR", "noseR", "nostrilR", 0.56],
  ["bagR", "cheekR", "boneR", 0.66],
  ["bagR", "nostrilR", "cheekR", 0.5],
  ["boneL", "templeL", "cheekL", 0.2],
  ["boneR", "cheekR", "templeR", 0.62],
];

const BEARD: readonly Face[] = [
  // A short grey beard and moustache, faceted darker than the skin.
  ["nostrilL", "stacheL", "stache", 0.22],
  ["nostrilL", "stache", "tip", 0.26],
  ["tip", "stache", "nostrilR", 0.4],
  ["stache", "stacheR", "nostrilR", 0.36],
  ["stacheL", "mouth", "stache", 0.12],
  ["stache", "mouth", "stacheR", 0.16],
  ["cheekL", "jawL", "stacheL", 0.2],
  ["cheekL", "stacheL", "nostrilL", 0.24],
  ["cheekR", "stacheR", "jawR", 0.46],
  ["cheekR", "nostrilR", "stacheR", 0.5],
  ["jawL", "beardL", "stacheL", 0.26],
  ["beardL", "beardLowL", "stacheL", 0.3],
  ["stacheL", "beardLowL", "mouth", 0.34],
  ["mouth", "beardLowL", "chin", 0.38],
  ["mouth", "chin", "beardLowR", 0.48],
  ["mouth", "beardLowR", "stacheR", 0.44],
  ["stacheR", "beardLowR", "beardR", 0.52],
  ["stacheR", "beardR", "jawR", 0.56],
  ["earLowL", "jawL", "cheekL", 0.16],
  ["earLowR", "cheekR", "jawR", 0.5],
];

const BODY: readonly Face[] = [
  ["neckL", "neckLowL", "beardLowL", 0.12],
  ["beardLowL", "neckLowL", "neckLowR", 0.16],
  ["beardLowL", "neckLowR", "beardLowR", 0.2],
  ["beardLowR", "neckLowR", "neckR", 0.3],
  ["edgeL", "shoulderL", "neckLowL", 0.12],
  ["edgeL", "neckLowL", "collarL", 0.1],
  ["edgeL", "collarL", "collar", 0.14],
  ["edgeR", "neckLowR", "shoulderR", 0.36],
  ["edgeR", "collarR", "neckLowR", 0.3],
  ["edgeR", "collar", "collarR", 0.24],
  ["neckLowL", "collar", "collarL", 0.08],
  ["neckLowL", "neckLowR", "collar", 0.18],
  ["neckLowR", "collarR", "collar", 0.22],
];

/** Lines drawn over the faces: wrinkles, brow, the eyes themselves. */
const LINES: readonly (readonly Point[])[] = [
  [
    [78, 92],
    [100, 88],
    [122, 92],
  ],
  [
    [74, 100],
    [100, 96],
    [126, 100],
  ],
  [
    [60, 112],
    [90, 104],
  ],
  [
    [110, 104],
    [140, 112],
  ],
  [
    [64, 132],
    [70, 140],
  ],
  [
    [136, 132],
    [130, 140],
  ],
];

function shade(light: number, cast: number): string {
  // Blue-grey glass, warmed a little where the persona's colour falls.
  const l = 6 + light * 34;
  return `hsl(${200 - cast * 40} ${18 + cast * 10}% ${l.toFixed(1)}%)`;
}

function polygon(face: Face, cast: number) {
  const [a, b, c, light] = face;
  const points = [P[a], P[b], P[c]].map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <polygon
      key={`${a}-${b}-${c}`}
      points={points}
      fill={shade(light, cast)}
      stroke={shade(light, cast)}
      strokeWidth={0.6}
    />
  );
}

/**
 * Your reflection in the black glass of the dead phone: the person the
 * run turned you into (see docs/reflection-personas.md). Only The Hermit
 * is drawn so far. A tag beside the phone says who and why.
 */
function ReflectionFace({ state }: { state: ReflectionState }) {
  const persona = personaOf(state);
  const cast = Math.min(state.rage, 1) * 0.5;
  return (
    <div className="reflection" data-persona={persona.id}>
      <i className="reflection-sheen" aria-hidden="true" />
      <svg viewBox="0 0 200 300" role="img" aria-label={persona.name}>
        <g className="reflection-figure">
          {BODY.map((face) => polygon(face, cast))}
          {SKIN.map((face) => polygon(face, cast))}
          {BEARD.map((face) => polygon(face, cast * 0.5))}
          {LINES.map((line, i) => (
            <polyline
              key={i}
              points={line.map(([x, y]) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="hsl(205 20% 8%)"
              strokeWidth={1.6}
            />
          ))}
          <rect x="74" y="121" width="10" height="4" fill="hsl(200 30% 70%)" />
          <rect x="116" y="121" width="10" height="4" fill="hsl(200 30% 78%)" />
          <rect x="80" y="121" width="2" height="2" fill="hsl(190 60% 92%)" />
          <rect x="122" y="121" width="2" height="2" fill="hsl(190 60% 96%)" />
        </g>
      </svg>
    </div>
  );
}

export default ReflectionFace;
