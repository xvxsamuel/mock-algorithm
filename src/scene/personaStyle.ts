import type { PersonaId } from "../algorithm/reflection";
import { lerp, mix, type Vec3 } from "./math";

export type HandVisuals = {
  skin: Vec3;
  nail: Vec3;
  sleeve: Vec3;
  cuff: Vec3;
  /** Extra nail extension at turned = 1. */
  nailGrowth: number;
  /** Finger thinning factor at turned = 1 (0 = normal, 0.28 = bony). */
  thinning: number;
  /** Knuckle prominence multiplier at turned = 1. */
  knuckleScale: number;
  /** Finger reach extension past phone edge at turned = 1. */
  reachExtend: number;
  /** Crease opacity/thickness (0 = smooth neutral, 1 = deep wrinkles). */
  creases: number;
  /** Gold ring rendered on ring finger (THE CUSTOMER). */
  ring: boolean;
  /** Subtle thumb tremor amplitude in hand units (THE SKIMMER). */
  tremor: number;
};

export type BodyVisuals = {
  top: Vec3;
  topDark: Vec3;
  trousers: Vec3;
  sock: Vec3;
  shoe: Vec3;
  button: Vec3;
};

export type CabinForeshadow = {
  /** Multiplier on visual decay (Skeptic = 0.62 slower decay). */
  decayScale: number;
  /** Extra window watchers / padlocks (Skeptic Refusal Paradox = +1). */
  extraWatchers: number;
  /** Multiplier on candle/fire warmth (Hermit dims slightly faster). */
  fireScale: number;
  /** Multiplier on phone screen glow (Moth = 1.18). */
  glowScale: number;
};

export type PersonaVisualProfile = {
  hand: HandVisuals;
  body: BodyVisuals;
  cabin: CabinForeshadow;
};

/** Clean Frame-0 baseline: your own neutral hand & everyday charcoal crewneck. */
export const NEUTRAL_HAND: HandVisuals = {
  // Match the base skin pigment of the Expert mesh on the title screen.
  skin: [210 / 255, 164 / 255, 122 / 255],
  nail: [0.88, 0.73, 0.61],
  sleeve: [0.27, 0.29, 0.33],
  cuff: [0.34, 0.36, 0.4],
  nailGrowth: 0,
  thinning: 0,
  knuckleScale: 0.96,
  reachExtend: 0,
  creases: 0,
  ring: false,
  tremor: 0,
};

export const NEUTRAL_BODY: BodyVisuals = {
  top: [0.27, 0.29, 0.33],
  topDark: [0.2, 0.22, 0.25],
  trousers: [0.24, 0.28, 0.36],
  sock: [0.46, 0.46, 0.48],
  shoe: [0.2, 0.21, 0.24],
  button: [0.35, 0.37, 0.41],
};

const PROFILES: Record<PersonaId, PersonaVisualProfile> = {
  hermit: {
    hand: {
      skin: [0.5, 0.55, 0.4],
      nail: [0.4, 0.36, 0.18],
      sleeve: [0.3, 0.34, 0.2],
      cuff: [0.78, 0.74, 0.64],
      nailGrowth: 1.55,
      thinning: 0.28,
      knuckleScale: 1.04,
      reachExtend: 0.7,
      creases: 1.0,
      ring: false,
      tremor: 0,
    },
    body: {
      top: [0.3, 0.34, 0.2],
      topDark: [0.22, 0.25, 0.15],
      trousers: [0.42, 0.39, 0.33],
      sock: [0.5, 0.48, 0.44],
      shoe: [0.32, 0.13, 0.11],
      button: [0.55, 0.45, 0.3],
    },
    cabin: {
      decayScale: 1.08,
      extraWatchers: 0,
      fireScale: 0.85,
      glowScale: 1.0,
    },
  },
  firebrand: {
    hand: {
      skin: [0.84, 0.49, 0.43],
      nail: [0.76, 0.58, 0.5],
      sleeve: [0.28, 0.13, 0.14],
      cuff: [0.2, 0.1, 0.11],
      nailGrowth: 0.2,
      thinning: 0.06,
      knuckleScale: 1.12,
      reachExtend: 0.22,
      creases: 0.55,
      ring: false,
      tremor: 0.22,
    },
    body: {
      top: [0.28, 0.13, 0.14],
      topDark: [0.19, 0.08, 0.09],
      trousers: [0.18, 0.18, 0.21],
      sock: [0.3, 0.28, 0.28],
      shoe: [0.14, 0.13, 0.13],
      button: [0.52, 0.22, 0.2],
    },
    cabin: {
      decayScale: 1.05,
      extraWatchers: 0,
      fireScale: 1.06,
      glowScale: 1.04,
    },
  },
  regular: {
    hand: {
      skin: [0.76, 0.66, 0.6],
      nail: [0.84, 0.76, 0.7],
      sleeve: [0.21, 0.27, 0.36],
      cuff: [0.3, 0.36, 0.46],
      nailGrowth: 0.12,
      thinning: 0.05,
      knuckleScale: 0.96,
      reachExtend: 0.1,
      creases: 0.15,
      ring: false,
      tremor: 0,
    },
    body: {
      top: [0.21, 0.27, 0.36],
      topDark: [0.15, 0.2, 0.28],
      trousers: [0.26, 0.28, 0.33],
      sock: [0.64, 0.62, 0.58],
      shoe: [0.28, 0.24, 0.22],
      button: [0.46, 0.5, 0.56],
    },
    cabin: {
      decayScale: 0.92,
      extraWatchers: 0,
      fireScale: 0.96,
      glowScale: 1.06,
    },
  },
  customer: {
    hand: {
      skin: [0.84, 0.68, 0.57],
      nail: [0.92, 0.78, 0.74],
      sleeve: [0.58, 0.49, 0.38],
      cuff: [0.76, 0.68, 0.56],
      nailGrowth: 0.42,
      thinning: 0.04,
      knuckleScale: 0.94,
      reachExtend: 0.08,
      creases: 0,
      ring: true,
      tremor: 0,
    },
    body: {
      top: [0.58, 0.49, 0.38],
      topDark: [0.44, 0.36, 0.27],
      trousers: [0.22, 0.21, 0.22],
      sock: [0.78, 0.75, 0.7],
      shoe: [0.62, 0.56, 0.48],
      button: [0.82, 0.68, 0.34],
    },
    cabin: {
      decayScale: 0.95,
      extraWatchers: 0,
      fireScale: 0.95,
      glowScale: 1.1,
    },
  },
  skimmer: {
    hand: {
      skin: [0.74, 0.64, 0.61],
      nail: [0.76, 0.68, 0.65],
      sleeve: [0.18, 0.19, 0.22],
      cuff: [0.28, 0.3, 0.34],
      nailGrowth: 0.05,
      thinning: 0.16,
      knuckleScale: 1.03,
      reachExtend: 0.28,
      creases: 0.3,
      ring: false,
      tremor: 0.6,
    },
    body: {
      top: [0.18, 0.19, 0.22],
      topDark: [0.12, 0.13, 0.16],
      trousers: [0.16, 0.18, 0.23],
      sock: [0.36, 0.38, 0.42],
      shoe: [0.15, 0.16, 0.2],
      button: [0.45, 0.48, 0.54],
    },
    cabin: {
      decayScale: 1.0,
      extraWatchers: 0,
      fireScale: 0.9,
      glowScale: 1.08,
    },
  },
  moth: {
    hand: {
      skin: [0.66, 0.71, 0.76],
      nail: [0.74, 0.84, 0.88],
      sleeve: [0.16, 0.2, 0.3],
      cuff: [0.24, 0.32, 0.44],
      nailGrowth: 0.55,
      thinning: 0.18,
      knuckleScale: 1.0,
      reachExtend: 0.42,
      creases: 0.25,
      ring: false,
      tremor: 0.15,
    },
    body: {
      top: [0.16, 0.2, 0.3],
      topDark: [0.1, 0.14, 0.22],
      trousers: [0.15, 0.18, 0.26],
      sock: [0.42, 0.48, 0.56],
      shoe: [0.14, 0.17, 0.24],
      button: [0.46, 0.68, 0.76],
    },
    cabin: {
      decayScale: 1.02,
      extraWatchers: 0,
      fireScale: 0.88,
      glowScale: 1.18,
    },
  },
  skeptic: {
    hand: {
      skin: [0.79, 0.64, 0.55],
      nail: [0.84, 0.74, 0.65],
      sleeve: [0.24, 0.28, 0.27],
      cuff: [0.34, 0.38, 0.37],
      nailGrowth: 0.04,
      thinning: 0.02,
      knuckleScale: 0.97,
      reachExtend: 0.04,
      creases: 0.05,
      ring: false,
      tremor: 0,
    },
    body: {
      top: [0.24, 0.28, 0.27],
      topDark: [0.17, 0.21, 0.2],
      trousers: [0.24, 0.27, 0.31],
      sock: [0.44, 0.45, 0.45],
      shoe: [0.2, 0.2, 0.22],
      button: [0.44, 0.52, 0.5],
    },
    cabin: {
      // Refusal Paradox: hut decays 38% slower, yet +1 extra window watcher & padlock appear
      decayScale: 0.62,
      extraWatchers: 1,
      fireScale: 1.08,
      glowScale: 0.96,
    },
  },
};

export function blendedHandVisuals(
  persona: PersonaId | null,
  turned: number,
): HandVisuals {
  if (persona === null || turned <= 0.001) return NEUTRAL_HAND;
  const target = PROFILES[persona].hand;
  return {
    skin: mix(NEUTRAL_HAND.skin, target.skin, turned),
    nail: mix(NEUTRAL_HAND.nail, target.nail, turned),
    sleeve: mix(NEUTRAL_HAND.sleeve, target.sleeve, turned),
    cuff: mix(NEUTRAL_HAND.cuff, target.cuff, turned),
    nailGrowth: lerp(NEUTRAL_HAND.nailGrowth, target.nailGrowth, turned),
    thinning: lerp(NEUTRAL_HAND.thinning, target.thinning, turned),
    knuckleScale: lerp(NEUTRAL_HAND.knuckleScale, target.knuckleScale, turned),
    reachExtend: lerp(NEUTRAL_HAND.reachExtend, target.reachExtend, turned),
    creases: lerp(NEUTRAL_HAND.creases, target.creases, turned),
    ring: target.ring && turned >= 0.45,
    tremor: lerp(NEUTRAL_HAND.tremor, target.tremor, turned),
  };
}

export function blendedBodyVisuals(
  persona: PersonaId | null,
  turned: number,
): BodyVisuals {
  if (persona === null || turned <= 0.001) return NEUTRAL_BODY;
  const target = PROFILES[persona].body;
  return {
    top: mix(NEUTRAL_BODY.top, target.top, turned),
    topDark: mix(NEUTRAL_BODY.topDark, target.topDark, turned),
    trousers: mix(NEUTRAL_BODY.trousers, target.trousers, turned),
    sock: mix(NEUTRAL_BODY.sock, target.sock, turned),
    shoe: mix(NEUTRAL_BODY.shoe, target.shoe, turned),
    button: mix(NEUTRAL_BODY.button, target.button, turned),
  };
}

export function cabinForeshadowOf(persona: PersonaId | null): CabinForeshadow {
  if (persona === null) {
    return { decayScale: 1, extraWatchers: 0, fireScale: 1, glowScale: 1 };
  }
  return PROFILES[persona].cabin;
}
