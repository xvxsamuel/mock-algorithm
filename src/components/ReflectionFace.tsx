import type { PersonaId, ReflectionState } from "../algorithm/reflection";
import { PORTRAITS } from "../data/portraits";
import { usePortrait } from "../hooks/usePortrait";
import type { PortraitRenderer } from "../scene/portrait";
import "./ReflectionFace.css";

type Point = readonly [number, number];
type Face = readonly [string, string, string, number];

/* Base 200x300 low-poly facial mesh shared cleanly across all 7 personas.
   Each persona overrides key landmark points (brow, jaw, eyes, hair/head),
   lighting hue/saturation/contrast, beard/hair facets, eye geometry, and
   signature overlays (ring-light catchlights for Customer, dilated screen
   reflection for Moth, cyan [ ] targeting brackets for Skeptic). */
const BASE_P: Record<string, Point> = {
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
  chin: [100, 240],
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

const SKIN: readonly Face[] = [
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
  ["browOutL", "eyeOutL", "browInL", 0.16],
  ["browInL", "eyeOutL", "eyeInL", 0.12],
  ["browInL", "eyeInL", "bridge", 0.24],
  ["bridge", "eyeInR", "browInR", 0.3],
  ["browInR", "eyeInR", "eyeOutR", 0.2],
  ["browInR", "eyeOutR", "browOutR", 0.34],
  ["eyeOutL", "bagL", "eyeInL", 0.3],
  ["eyeOutL", "boneL", "bagL", 0.4],
  ["eyeInR", "bagR", "eyeOutR", 0.48],
  ["bagR", "boneR", "eyeOutR", 0.6],
  ["templeL", "eyeOutL", "browOutL", 0.22],
  ["templeL", "boneL", "eyeOutL", 0.28],
  ["templeR", "browOutR", "eyeOutR", 0.62],
  ["templeR", "eyeOutR", "boneR", 0.7],
  ["templeL", "earTopL", "earLowL", 0.18],
  ["templeL", "earLowL", "cheekL", 0.24],
  ["templeR", "earLowR", "earTopR", 0.66],
  ["templeR", "cheekR", "earLowR", 0.58],
  ["bridge", "eyeInL", "noseL", 0.36],
  ["bridge", "noseL", "tip", 0.5],
  ["bridge", "tip", "noseR", 0.82],
  ["bridge", "noseR", "eyeInR", 0.7],
  ["noseL", "nostrilL", "tip", 0.3],
  ["noseR", "tip", "nostrilR", 0.64],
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

const LOWER_FACE: readonly Face[] = [
  ["nostrilL", "stacheL", "stache", 0.36],
  ["nostrilL", "stache", "tip", 0.4],
  ["tip", "stache", "nostrilR", 0.58],
  ["stache", "stacheR", "nostrilR", 0.54],
  ["stacheL", "mouth", "stache", 0.22],
  ["stache", "mouth", "stacheR", 0.28],
  ["cheekL", "jawL", "stacheL", 0.32],
  ["cheekL", "stacheL", "nostrilL", 0.38],
  ["cheekR", "stacheR", "jawR", 0.62],
  ["cheekR", "nostrilR", "stacheR", 0.66],
  ["jawL", "beardL", "stacheL", 0.3],
  ["beardL", "beardLowL", "stacheL", 0.34],
  ["stacheL", "beardLowL", "mouth", 0.42],
  ["mouth", "beardLowL", "chin", 0.48],
  ["mouth", "chin", "beardLowR", 0.6],
  ["mouth", "beardLowR", "stacheR", 0.56],
  ["stacheR", "beardLowR", "beardR", 0.62],
  ["stacheR", "beardR", "jawR", 0.64],
  ["earLowL", "jawL", "cheekL", 0.22],
  ["earLowR", "cheekR", "jawR", 0.56],
];

const BODY: readonly Face[] = [
  ["neckL", "neckLowL", "beardLowL", 0.14],
  ["beardLowL", "neckLowL", "neckLowR", 0.18],
  ["beardLowL", "neckLowR", "beardLowR", 0.22],
  ["beardLowR", "neckLowR", "neckR", 0.32],
  ["edgeL", "shoulderL", "neckLowL", 0.14],
  ["edgeL", "neckLowL", "collarL", 0.12],
  ["edgeL", "collarL", "collar", 0.16],
  ["edgeR", "neckLowR", "shoulderR", 0.38],
  ["edgeR", "collarR", "neckLowR", 0.32],
  ["edgeR", "collar", "collarR", 0.26],
  ["neckLowL", "collar", "collarL", 0.1],
  ["neckLowL", "neckLowR", "collar", 0.2],
  ["neckLowR", "collarR", "collar", 0.24],
];

type PersonaFaceSpec = {
  hue: number;
  sat: number;
  lowerDarken: number;
  points: Partial<Record<string, Point>>;
  lines: readonly (readonly Point[])[];
  eyeHeight: number;
  eyeWidth: number;
  eyeY: number;
  pupilColor: string;
  scleraColor: string;
  ringLight?: boolean;
  targetingBrackets?: boolean;
  wideGlow?: boolean;
};

const PERSONA_FACES: Record<PersonaId, PersonaFaceSpec> = {
  hermit: {
    hue: 192,
    sat: 18,
    lowerDarken: 0.64,
    points: {
      chin: [100, 246],
      bagL: [80, 141],
      bagR: [120, 141],
    },
    lines: [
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
        [64, 134],
        [72, 142],
      ],
      [
        [136, 134],
        [128, 142],
      ],
    ],
    eyeHeight: 4,
    eyeWidth: 10,
    eyeY: 121,
    scleraColor: "hsl(195 28% 68%)",
    pupilColor: "hsl(190 60% 92%)",
  },
  firebrand: {
    hue: 8,
    sat: 38,
    lowerDarken: 0.92,
    points: {
      browInL: [88, 114],
      browInR: [112, 114],
      browOutL: [58, 106],
      browOutR: [142, 106],
      jawL: [54, 198],
      jawR: [146, 198],
      mouth: [100, 185],
    },
    lines: [
      [
        [86, 98],
        [94, 112],
      ],
      [
        [114, 98],
        [106, 112],
      ],
      [
        [58, 106],
        [88, 114],
      ],
      [
        [112, 114],
        [142, 106],
      ],
      [
        [82, 186],
        [100, 183],
        [118, 186],
      ],
    ],
    eyeHeight: 4,
    eyeWidth: 11,
    eyeY: 122,
    scleraColor: "hsl(10 42% 72%)",
    pupilColor: "hsl(355 85% 90%)",
  },
  regular: {
    hue: 208,
    sat: 28,
    lowerDarken: 0.95,
    points: {
      browInL: [88, 109],
      browInR: [112, 109],
      cheekL: [54, 166],
      cheekR: [146, 166],
      jawL: [62, 194],
      jawR: [138, 194],
      chin: [100, 232],
    },
    lines: [
      [
        [62, 112],
        [88, 109],
      ],
      [
        [112, 109],
        [138, 112],
      ],
      [
        [86, 187],
        [100, 189],
        [114, 187],
      ],
    ],
    eyeHeight: 3,
    eyeWidth: 11,
    eyeY: 123,
    scleraColor: "hsl(206 38% 72%)",
    pupilColor: "hsl(195 75% 94%)",
  },
  customer: {
    hue: 34,
    sat: 26,
    lowerDarken: 0.98,
    points: {
      crownL: [66, 46],
      crownR: [134, 46],
      boneL: [58, 144],
      boneR: [142, 144],
      jawL: [62, 192],
      jawR: [138, 192],
      chin: [100, 230],
    },
    lines: [
      [
        [62, 110],
        [89, 106],
      ],
      [
        [111, 106],
        [138, 110],
      ],
      [
        [85, 185],
        [100, 188],
        [115, 185],
      ],
    ],
    eyeHeight: 5,
    eyeWidth: 11,
    eyeY: 120,
    scleraColor: "hsl(36 32% 76%)",
    pupilColor: "#ffffff",
    ringLight: true,
  },
  skimmer: {
    hue: 222,
    sat: 22,
    lowerDarken: 0.9,
    points: {
      browInL: [89, 104],
      browInR: [111, 104],
      browOutL: [60, 110],
      browOutR: [140, 110],
      cheekL: [56, 162],
      cheekR: [144, 162],
      jawL: [64, 194],
      jawR: [136, 194],
      chin: [100, 234],
    },
    lines: [
      [
        [60, 110],
        [89, 104],
      ],
      [
        [111, 104],
        [140, 110],
      ],
      [
        [72, 134],
        [86, 136],
      ],
      [
        [114, 136],
        [128, 134],
      ],
      [
        [84, 187],
        [116, 187],
      ],
    ],
    eyeHeight: 5,
    eyeWidth: 12,
    eyeY: 120,
    scleraColor: "hsl(214 35% 78%)",
    pupilColor: "hsl(190 80% 95%)",
  },
  moth: {
    hue: 196,
    sat: 42,
    lowerDarken: 0.92,
    points: {
      browInL: [88, 103],
      browInR: [112, 103],
      browOutL: [59, 107],
      browOutR: [141, 107],
      mouth: [100, 192],
      chin: [100, 234],
    },
    lines: [
      [
        [59, 107],
        [88, 103],
      ],
      [
        [112, 103],
        [141, 107],
      ],
      [
        [89, 191],
        [100, 194],
        [111, 191],
      ],
    ],
    eyeHeight: 7,
    eyeWidth: 13,
    eyeY: 119,
    scleraColor: "hsl(192 55% 80%)",
    pupilColor: "hsl(186 95% 96%)",
    wideGlow: true,
  },
  skeptic: {
    hue: 194,
    sat: 16,
    lowerDarken: 0.96,
    points: {
      browInL: [88, 108],
      browInR: [112, 105],
      browOutL: [60, 110],
      browOutR: [140, 108],
      jawL: [60, 194],
      jawR: [140, 194],
      chin: [100, 232],
    },
    lines: [
      [
        [60, 110],
        [88, 108],
      ],
      [
        [112, 105],
        [140, 108],
      ],
      [
        [84, 186],
        [100, 186],
        [116, 185],
      ],
    ],
    eyeHeight: 4,
    eyeWidth: 11,
    eyeY: 121,
    scleraColor: "hsl(190 25% 76%)",
    pupilColor: "hsl(185 75% 95%)",
    targetingBrackets: true,
  },
};

function shade(light: number, hue: number, sat: number): string {
  const l = 6 + Math.min(Math.max(light, 0), 1) * 35;
  return `hsl(${hue} ${sat}% ${l.toFixed(1)}%)`;
}

/**
 * Your reflection in the black glass of the dead phone: renders all 7 distinct
 * low-poly persona silhouettes, lighting casts, eye states, and overlays.
 */
function ReflectionFace({
  state,
  onRenderer,
}: {
  state: ReflectionState;
  onRenderer: (renderer: PortraitRenderer | null) => void;
}) {
  const portrait = PORTRAITS[state.persona.id];
  const canvas = usePortrait(portrait, onRenderer);
  if (canvas) {
    return (
      <div className="reflection" data-persona={portrait.id}>
        <canvas
          ref={canvas}
          width={216}
          height={468}
          role="img"
          aria-label={portrait.name}
        />
      </div>
    );
  }
  const { persona } = state;
  const spec = PERSONA_FACES[persona.id];
  const pts: Record<string, Point> = {
    ...BASE_P,
    ...(spec.points as Record<string, Point>),
  };

  const renderPoly = (face: Face, scaleLight = 1) => {
    const [a, b, c, light] = face;
    const points = [pts[a], pts[b], pts[c]]
      .map(([x, y]) => `${x},${y}`)
      .join(" ");
    const color = shade(light * scaleLight, spec.hue, spec.sat);
    return (
      <polygon
        key={`${a}-${b}-${c}`}
        points={points}
        fill={color}
        stroke={color}
        strokeWidth={0.6}
      />
    );
  };

  return (
    <div className="reflection" data-persona={persona.id}>
      <i className="reflection-sheen" aria-hidden="true" />
      <svg viewBox="0 0 200 300" role="img" aria-label={persona.name}>
        <g className="reflection-figure">
          {BODY.map((face) => renderPoly(face, 0.85))}
          {SKIN.map((face) => renderPoly(face, 1))}
          {LOWER_FACE.map((face) => renderPoly(face, spec.lowerDarken))}
          {spec.lines.map((line, i) => (
            <polyline
              key={i}
              points={line.map(([x, y]) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="hsl(205 20% 8%)"
              strokeWidth={1.6}
            />
          ))}
          {/* Eyes + catchlights */}
          <rect
            x={79 - spec.eyeWidth / 2}
            y={spec.eyeY}
            width={spec.eyeWidth}
            height={spec.eyeHeight}
            fill={spec.scleraColor}
          />
          <rect
            x={121 - spec.eyeWidth / 2}
            y={spec.eyeY}
            width={spec.eyeWidth}
            height={spec.eyeHeight}
            fill={spec.scleraColor}
          />
          <rect
            x={79}
            y={spec.eyeY + (spec.wideGlow ? 1 : 0)}
            width={spec.wideGlow ? 4 : 2.5}
            height={spec.wideGlow ? 4 : 2.5}
            fill={spec.pupilColor}
          />
          <rect
            x={121}
            y={spec.eyeY + (spec.wideGlow ? 1 : 0)}
            width={spec.wideGlow ? 4 : 2.5}
            height={spec.wideGlow ? 4 : 2.5}
            fill={spec.pupilColor}
          />
          {/* THE CUSTOMER: ring-light circular catchlights */}
          {spec.ringLight && (
            <>
              <circle
                cx="79"
                cy={spec.eyeY + 2.5}
                r="2.4"
                fill="none"
                stroke="#fff8e0"
                strokeWidth="0.9"
              />
              <circle
                cx="121"
                cy={spec.eyeY + 2.5}
                r="2.4"
                fill="none"
                stroke="#fff8e0"
                strokeWidth="0.9"
              />
            </>
          )}
          {/* THE SKEPTIC: Refusal Paradox cyan [ ] targeting brackets */}
          {spec.targetingBrackets && (
            <g
              fill="none"
              stroke="hsl(188 84% 72%)"
              strokeWidth="1.8"
              opacity="0.72"
            >
              <path d="M40 72 V54 H58" />
              <path d="M142 54 H160 V72" />
              <path d="M160 226 V244 H142" />
              <path d="M58 244 H40 V226" />
              <text
                x="100"
                y="264"
                textAnchor="middle"
                fill="hsl(188 84% 72%)"
                stroke="none"
                fontSize="8"
                fontFamily="monospace"
                letterSpacing="1.6"
              >
                FILED AS: HARD TO PUSH
              </text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}

export default ReflectionFace;
