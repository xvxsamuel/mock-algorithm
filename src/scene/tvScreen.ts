import type { CaseFile } from "../data/politics";
import { isStoryReport, type NewsGraphic, type NewsReport } from "../data/news";
import {
  clamp,
  cross,
  dot,
  lerp,
  mix,
  normalize,
  sub,
  type Vec3,
} from "./math";

/* Renders the hut's CRT news broadcast onto a 640x480 2D canvas that WebGL
   uploads and samples at native display resolution through the CRT glass pass.
   A classic 4:3 news broadcast: the deadpan carp anchor behind a news desk,
   an over-the-shoulder graphic with one big figure, a white headline plate
   and a slim crawl. The TV is read from across the room, so nothing on it is
   set small; the card beside the TV carries the details. */

export const TV_WIDTH = 640;
export const TV_HEIGHT = 480;

const FONT_DISPLAY =
  '"Arial Narrow", "Franklin Gothic Medium", "Helvetica Neue", Arial, sans-serif';
const FONT_NEWS = '"Helvetica Neue", "Segoe UI", Arial, Helvetica, sans-serif';

/** What the feed did in your session, one short line each. */
export type TvSessionBridge = {
  labels: readonly string[];
};

export type TvFrameInput = {
  report: NewsReport;
  /** Seconds since the page opened, for the ticker, anchor speech, and source cycling. */
  time: number;
  /** 0 to 1: brief static burst right after a channel/report cut. */
  glitch: number;
  /** 0 to 1: overall room decay, adding subtle background snow late at night. */
  decay: number;
  /** Optional opening card at the ending: what the feed did in your session. */
  sessionBridge?: TvSessionBridge | null;
  /** A CASE FILES card shown instead of the anchor, or null. */
  caseFile?: CaseFile | null;
  /** Its place in the segment: "2/6". */
  casePip?: readonly [number, number];
  /** How far down the rabbit hole the feed has taken you, or null before
      the push. */
  push?: TvPush | null;
};

/** The push, as the TV shows it. */
export type TvPush = {
  /** The step you are on, 1 to 5. */
  step: number;
  /** That step's headline: "The West started this". */
  title: string;
  /** Where you started, or null on the first step. */
  from: string | null;
  /** True for the few seconds after a new step, when the whole screen is
      its headline card; after that only a small bug stays in the corner. */
  card: boolean;
};

export type TvScreen = {
  canvas: HTMLCanvasElement;
  render: (input: TvFrameInput) => void;
};

type BroadcastTheme = {
  wallTop: string;
  wallBot: string;
  wallGlow: string;
  windowTint: string;
  deskTop: string;
  deskFront: string;
  deskTrim: string;
  otsHeaderBg: string;
  otsStatBg: string;
  otsAccent: string;
  kickerBg: string;
  kickerText: string;
  tickerBg: string;
  tickerRule: string;
  tieColor: string;
  rimTint: string;
};

function themeFor(report: NewsReport): BroadcastTheme {
  const sev = report.severity;
  const isBreaking =
    report.tag === "BREAKING" || report.tag === "CRISIS DESK" || sev >= 0.7;
  const isSpecial =
    report.tag === "SPECIAL REPORT" ||
    report.tag === "INVESTIGATION" ||
    report.tag === "ATTENTION" ||
    report.tag === "TECH ALERT";

  if (sev >= 0.7) {
    return {
      wallTop: "#141828",
      wallBot: "#24111a",
      wallGlow: "rgba(186, 46, 58, 0.24)",
      windowTint: "#121829",
      deskTop: "#493022",
      deskFront: "#151a28",
      deskTrim: "#c8963e",
      otsHeaderBg: "#7d1720",
      otsStatBg: "#1b1019",
      otsAccent: "#d42b35",
      kickerBg: "#c41822",
      kickerText: "#ffffff",
      tickerBg: "#8f131b",
      tickerRule: "#e2b23b",
      tieColor: "#9c1b24",
      rimTint: "#d95b66",
    };
  }

  if (sev >= 0.34) {
    return {
      wallTop: "#132440",
      wallBot: "#1c2c48",
      wallGlow: "rgba(218, 160, 62, 0.16)",
      windowTint: "#10203a",
      deskTop: "#563826",
      deskFront: "#13223a",
      deskTrim: "#d2a03c",
      otsHeaderBg: isBreaking ? "#8c1a22" : "#18335c",
      otsStatBg: "#10203b",
      otsAccent: isBreaking ? "#cf232c" : "#d69c28",
      kickerBg: isBreaking ? "#c41822" : "#cf8e18",
      kickerText: isBreaking ? "#ffffff" : "#10151e",
      tickerBg: "#941820",
      tickerRule: "#e3b43c",
      tieColor: "#8f222a",
      rimTint: "#e2b462",
    };
  }

  return {
    wallTop: "#15325c",
    wallBot: "#0f2342",
    wallGlow: "rgba(116, 174, 236, 0.18)",
    windowTint: "#0e2240",
    deskTop: "#5c3c28",
    deskFront: "#132542",
    deskTrim: "#d4a442",
    otsHeaderBg: "#163868",
    otsStatBg: "#102442",
    otsAccent: "#c92028",
    kickerBg: isSpecial ? "#c41a22" : "#194a8a",
    kickerText: "#ffffff",
    tickerBg: "#19355c",
    tickerRule: "#c92028",
    tieColor: "#9c222a",
    rimTint: "#9cc2eb",
  };
}

/**
 * Light the CRT screen casts into the hut: subtle in daylight, then growing
 * dominant and harsher as night falls and the news worsens until it is the
 * only light left in the room.
 */
export function tvLightFor(
  report: NewsReport,
  decay: number,
  night: number,
): Vec3 {
  const cold: Vec3 = [0.64, 0.84, 1.06];
  const bleak: Vec3 = [0.58, 0.68, 0.98];
  const alert: Vec3 = [1.14, 0.3, 0.34];

  const base = mix(cold, bleak, report.severity);
  // Late-stage breaking reports lean toward red. The light holds steady for
  // as long as a report is up: the walls are drawn in a few shades with dots
  // between them, so a light that pulsed, however slowly, made the dots on
  // every wall it reached flip back and forth.
  const lean =
    report.severity > 0.55 ? 0.5 * (report.severity - 0.5) * 0.55 : 0;
  const tint = mix(base, alert, clamp(lean, 0, 0.4));
  const dark = clamp(
    night * 0.72 + Math.pow(clamp(decay, 0, 1), 1.35) * 0.45,
    0,
    1,
  );
  const eased = dark * dark * (3 - 2 * dark);
  const strength = lerp(0.09, 1.95, eased);
  return [tint[0] * strength, tint[1] * strength, tint[2] * strength];
}

export function createTvScreen(): TvScreen {
  const canvas = document.createElement("canvas");
  canvas.width = TV_WIDTH;
  canvas.height = TV_HEIGHT;
  const ctx = canvas.getContext("2d");

  const render = ({
    report,
    time,
    glitch,
    decay,
    sessionBridge,
    caseFile,
    casePip,
    push,
  }: TvFrameInput): void => {
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = true;

    // Closing session bridge card leads the finale before real-world CASE FILES cycle.
    if (sessionBridge) {
      drawSessionBridge(ctx, sessionBridge, time);
      const noise = clamp(glitch + decay * 0.05, 0, 1);
      if (noise > 0.05) drawStatic(ctx, noise, time);
      return;
    }

    // Real-world CASE FILES always take precedence over late push cards.
    if (caseFile) {
      drawCaseFile(ctx, caseFile, casePip ?? [1, 1], time);
      const noise = clamp(glitch + decay * 0.05, 0, 1);
      if (noise > 0.05) drawStatic(ctx, noise, time);
      return;
    }

    if (push?.card) {
      drawPushCard(ctx, push);
      const noise = clamp(glitch + decay * 0.05, 0, 1);
      if (noise > 0.05) drawStatic(ctx, noise, time);
      return;
    }

    const theme = themeFor(report);

    // 1. Full-bleed broadcast studio backdrop (no top app bar, no sci-fi grid).
    drawStudioBackdrop(ctx, theme, report.severity);

    // 2. Carp news anchor seated naturally in the studio on the left, behind the desk.
    drawCarpAnchor(ctx, 168, 250, theme, report.severity, time);

    // 3. Full-width physical studio news desk spanning across the foreground.
    drawStudioDesk(ctx, 250, 168, theme);

    // 4. Over-the-shoulder (OTS) broadcast graphic slate on the right side of the studio.
    drawOtsSlate(ctx, report, theme, time);

    // 5. Channel bug, kicker flag, headline plate and news crawl.
    drawLowerThird(ctx, report, theme, time);

    // 6. The push's channel bug: which step of five you are on. News on
    // your own topic is not a step of it.
    if (push && !isStoryReport(report)) drawPushBug(ctx, push.step);

    // 7. Brief analog CRT static on channel/report cuts and faint late-night snow.
    const noiseAmount = clamp(glitch + decay * 0.05, 0, 1);
    if (noiseAmount > 0.05) {
      drawStatic(ctx, noiseAmount, time);
    }
  };

  return { canvas, render };
}

/**
 * Draws a physical-feeling television news studio set: studio cyclorama wall,
 * soft vertical studio sconces, frosted glass newsroom partition with muted
 * background desks/monitors, subtle world-map wash, and overhead key light.
 */
function drawStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: BroadcastTheme,
  severity: number,
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, 290);
  grad.addColorStop(0, theme.wallTop);
  grad.addColorStop(1, theme.wallBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TV_WIDTH, 292);

  // Soft studio spotlight glow behind the anchor seat.
  const spot = ctx.createRadialGradient(170, 130, 18, 170, 135, 220);
  spot.addColorStop(0, theme.wallGlow);
  spot.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, TV_WIDTH, 260);

  // Architectural studio wall paneling & subtle frosted newsroom window band.
  ctx.fillStyle = theme.windowTint;
  ctx.fillRect(0, 68, TV_WIDTH, 168);

  // Faint horizontal architectural blinds/trim bars behind glass.
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fillRect(0, 68, TV_WIDTH, 3);
  ctx.fillRect(0, 234, TV_WIDTH, 3);
  for (let y = 94; y < 230; y += 26) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
    ctx.fillRect(0, y, TV_WIDTH, 2);
  }

  // Soft out-of-focus newsroom silhouettes behind the frosted studio glass:
  // distant studio monitors and warm tungsten desk lamps.
  const monitors = [
    [34, 110, 44, 28],
    [254, 102, 50, 32],
    [262, 152, 38, 24],
    [420, 108, 48, 30],
    [548, 114, 42, 26],
  ] as const;
  for (const [mx, my, mw, mh] of monitors) {
    ctx.fillStyle =
      severity > 0.7 ? "rgba(180, 95, 102, 0.14)" : "rgba(130, 178, 232, 0.16)";
    ctx.fillRect(mx, my, mw, mh);
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(mx + 4, my + 5, mw - 8, 5);
  }

  // Subtle warm tungsten newsroom desk lamp pools in the background.
  const lamps = [
    [58, 188],
    [282, 194],
  ] as const;
  for (const [lx, ly] of lamps) {
    const lamp = ctx.createRadialGradient(lx, ly, 2, lx, ly, 42);
    lamp.addColorStop(
      0,
      severity > 0.7 ? "rgba(218, 134, 72, 0.18)" : "rgba(244, 198, 118, 0.24)",
    );
    lamp.addColorStop(1, "rgba(244, 198, 118, 0)");
    ctx.fillStyle = lamp;
    ctx.fillRect(lx - 44, ly - 44, 88, 88);
  }

  // Softly brushed vertical studio columns framing the anchor area.
  const columns = [
    [0, 26],
    [290, 20],
  ] as const;
  for (const [cx, cw] of columns) {
    ctx.fillStyle = "rgba(7, 13, 24, 0.45)";
    ctx.fillRect(cx, 0, cw, 252);
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.fillRect(cx + cw - 2, 0, 2, 252);
  }

  // Faint classic broadcast world-map silhouette behind the anchor.
  ctx.fillStyle = "rgba(215, 230, 250, 0.055)";
  const continents = [
    [54, 104, 48, 22],
    [76, 126, 26, 30],
    [138, 96, 56, 20],
    [152, 118, 34, 34],
    [206, 102, 58, 28],
    [232, 136, 30, 22],
  ] as const;
  for (const [x, y, w, h] of continents) {
    ctx.fillRect(x, y, w, h);
  }

  // Gentle top-down studio light falloff from the lighting grid.
  const topBeam = ctx.createLinearGradient(0, 0, 0, 96);
  topBeam.addColorStop(0, "rgba(255, 248, 234, 0.09)");
  topBeam.addColorStop(1, "rgba(255, 248, 234, 0)");
  ctx.fillStyle = topBeam;
  ctx.fillRect(30, 0, 260, 96);
}

/**
 * Draws the physical anchor desk spanning the full width of the studio shot,
 * with warm wood desktop, broadcast front fascia, brass trim, script pages,
 * ceramic mug, and a low broadcast desk microphone.
 */
function drawStudioDesk(
  ctx: CanvasRenderingContext2D,
  deskY: number,
  anchorX: number,
  theme: BroadcastTheme,
): void {
  // Warm studio wood desktop surface
  const topGrad = ctx.createLinearGradient(0, deskY, 0, deskY + 15);
  topGrad.addColorStop(0, theme.deskTop);
  topGrad.addColorStop(1, "#352116");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, deskY, TV_WIDTH, 15);

  // Subtle highlight bevel along front edge of the tabletop
  ctx.fillStyle = "rgba(255, 238, 210, 0.22)";
  ctx.fillRect(0, deskY, TV_WIDTH, 2);

  // Desk front fascia & brushed brass trim bar
  ctx.fillStyle = theme.deskFront;
  ctx.fillRect(0, deskY + 15, TV_WIDTH, 32);
  ctx.fillStyle = theme.deskTrim;
  ctx.fillRect(0, deskY + 15, TV_WIDTH, 3);

  // Anchor's printed script stack on the desk (left of center)
  ctx.fillStyle = "#e6e9ef";
  ctx.beginPath();
  ctx.moveTo(anchorX - 72, deskY + 3);
  ctx.lineTo(anchorX - 16, deskY + 2);
  ctx.lineTo(anchorX - 10, deskY + 12);
  ctx.lineTo(anchorX - 70, deskY + 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#92a0b5";
  ctx.fillRect(anchorX - 62, deskY + 5, 34, 2);
  ctx.fillRect(anchorX - 60, deskY + 9, 26, 2);

  // Slim broadcast desk microphone on stand
  ctx.fillStyle = "#1a202c";
  ctx.fillRect(anchorX + 26, deskY + 5, 20, 5);
  ctx.strokeStyle = "#2b3445";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(anchorX + 36, deskY + 5);
  ctx.lineTo(anchorX + 24, deskY - 19);
  ctx.stroke();
  ctx.fillStyle = "#161b24";
  ctx.beginPath();
  ctx.ellipse(anchorX + 21, deskY - 22, 7, 5, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#485468";
  ctx.fillRect(anchorX + 17, deskY - 24, 4, 2);

  // Ceramic broadcast studio mug on the desk
  const mugX = anchorX + 66;
  ctx.fillStyle = "#dfe5ee";
  ctx.fillRect(mugX, deskY - 14, 18, 20);
  ctx.fillStyle = "#b4c0d2";
  ctx.fillRect(mugX + 10, deskY - 14, 8, 20);
  ctx.fillStyle = "#b4c0d2";
  ctx.fillRect(mugX + 18, deskY - 10, 5, 3);
  ctx.fillRect(mugX + 21, deskY - 10, 3, 10);
  ctx.fillRect(mugX + 18, deskY - 2, 5, 3);
  ctx.fillStyle = "#b81820";
  ctx.fillRect(mugX, deskY - 7, 18, 5);
}

/**
 * Draws the over-the-shoulder (OTS) graphic on the right of the studio: a
 * picture of the story over one big figure. The TV sits across the room, so
 * nothing on it is smaller than the figure's caption would need to be; the
 * card beside the TV carries the words.
 */
function drawOtsSlate(
  ctx: CanvasRenderingContext2D,
  report: NewsReport,
  theme: BroadcastTheme,
  time: number,
): void {
  const x = 330;
  const y = 30;
  const w = 278;
  const h = 214;
  const stripH = 10;
  const chartH = 104;
  const statY = y + stripH + chartH;
  const statH = h - stripH - chartH;

  ctx.fillStyle = "rgba(0, 0, 0, 0.46)";
  ctx.fillRect(x + 6, y + 6, w, h);

  // Coloured desk strip along the top, in place of a written desk title.
  ctx.fillStyle = theme.otsHeaderBg;
  ctx.fillRect(x, y, w, stripH);
  ctx.fillStyle = theme.deskTrim;
  ctx.fillRect(x, y + stripH - 3, w, 3);

  drawBroadcastGraphic(ctx, report.graphic, x, y + stripH, w, chartH, time);

  ctx.fillStyle = theme.otsStatBg;
  ctx.fillRect(x, statY, w, statH);
  ctx.fillStyle = theme.otsAccent;
  ctx.fillRect(x, statY, w, 4);

  // The figure, as large as the plate lets it be.
  const statMaxW = w - 32;
  let statSize = 80;
  ctx.font = `800 ${statSize}px ${FONT_DISPLAY}`;
  while (statSize > 48 && ctx.measureText(report.stat).width > statMaxW) {
    statSize -= 2;
    ctx.font = `800 ${statSize}px ${FONT_DISPLAY}`;
  }
  const statMid = statY + 4 + (statH - 4) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
  ctx.fillText(report.stat, x + w / 2 + 3, statMid + 5);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(report.stat, x + w / 2, statMid + 2);

  ctx.strokeStyle = "#b9c6d8";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

/**
 * Draws the lower third: the kicker flag, a broad white headline plate in big
 * heavy type, and a slim news crawl. The left side of the picture keeps a
 * channel bug in the studio instead of a column of small labels.
 */
function drawLowerThird(
  ctx: CanvasRenderingContext2D,
  report: NewsReport,
  theme: BroadcastTheme,
  time: number,
): void {
  const safeLeft = 34;
  const safeRight = 606;
  const bannerY = 292;
  const bannerH = 126;
  const tickerY = bannerY + bannerH; // 422; the tube's rim hides the last rows
  const tickerTextY = tickerY + 25;

  // --- Channel bug, top left of the studio ---
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.fillRect(safeLeft + 3, 33, 82, 38);
  ctx.fillStyle = "#c81d25";
  ctx.fillRect(safeLeft, 30, 82, 38);
  ctx.fillStyle = "#e3b43c";
  ctx.fillRect(safeLeft, 64, 82, 4);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 28px ${FONT_DISPLAY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CH 4", safeLeft + 41, 48);

  // --- Kicker flag perched on the headline plate ---
  ctx.font = `800 28px ${FONT_DISPLAY}`;
  const flagW = Math.ceil(ctx.measureText(report.tag).width) + 40;
  const flagH = 40;
  const flagX = safeLeft;
  const flagY = bannerY - flagH;

  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.beginPath();
  ctx.moveTo(flagX + 4, flagY + 4);
  ctx.lineTo(flagX + flagW - 10, flagY + 4);
  ctx.lineTo(flagX + flagW + 6, bannerY);
  ctx.lineTo(flagX + 4, bannerY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = theme.kickerBg;
  ctx.beginPath();
  ctx.moveTo(flagX, flagY);
  ctx.lineTo(flagX + flagW - 14, flagY);
  ctx.lineTo(flagX + flagW + 2, bannerY);
  ctx.lineTo(flagX, bannerY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = theme.kickerText;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(report.tag, flagX + 16, flagY + flagH / 2 + 1);

  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(0, bannerY - 4, TV_WIDTH, 4);

  // --- Headline plate ---
  const plateGrad = ctx.createLinearGradient(0, bannerY, 0, bannerY + bannerH);
  plateGrad.addColorStop(0, "#f4f6f9");
  plateGrad.addColorStop(1, "#dfe4ec");
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, bannerY, TV_WIDTH, bannerH);
  ctx.fillStyle = theme.kickerBg;
  ctx.fillRect(0, bannerY, safeLeft - 12, bannerH);

  const headlineX = safeLeft;
  const headlineWidth = safeRight - headlineX;
  const headlineSize = fitWrappedSize(
    ctx,
    report.headline,
    headlineWidth,
    2,
    54,
    38,
    FONT_DISPLAY,
    "800",
  );
  ctx.font = `800 ${headlineSize}px ${FONT_DISPLAY}`;
  const headlineLines = wrapLines(ctx, report.headline, headlineWidth, 2);
  const lineStep = Math.round(headlineSize * 1.04);
  const totalTextH = headlineSize + (headlineLines.length - 1) * lineStep;
  const firstBaseline =
    bannerY + Math.round((bannerH - totalTextH) / 2 + headlineSize * 0.82);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#0a0f17";
  headlineLines.forEach((line, i) => {
    ctx.fillText(line, headlineX, firstBaseline + i * lineStep);
  });

  // --- Slim news crawl ---
  ctx.fillStyle = theme.tickerBg;
  ctx.fillRect(0, tickerY, TV_WIDTH, TV_HEIGHT - tickerY);
  ctx.fillStyle = theme.tickerRule;
  ctx.fillRect(0, tickerY, TV_WIDTH, 3);

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 30px ${FONT_NEWS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const marquee = `${report.ticker}   ▪   ${report.ticker}   ▪   `;
  const span = Math.max(ctx.measureText(marquee).width / 2, 1);
  const offset = ((time * 70) % span) | 0;
  ctx.fillText(marquee, -offset, tickerTextY);
}

type Pt = readonly [number, number];

/** Five flat-shading steps per material, dark to light, like a PSX palette. */
const CARP_SKIN: readonly (readonly string[])[] = [
  ["#2e1c0c", "#5c3a15", "#8e5c1f", "#c48a2d", "#ecbf58"], // healthy bronze
  ["#2a2214", "#544226", "#7c6339", "#a68750", "#ccb072"], // dulling
  ["#1c211d", "#38423a", "#58665a", "#7e8c7c", "#a6b09c"], // sickly grey-green
];
const CARP_LIP = ["#4a1c14", "#7a3224", "#a8503a", "#d27a5c", "#eea688"];
const SUIT = ["#0c111b", "#151d2c", "#202b40", "#2f3d58"];
const CARP_LIGHT = normalize([-0.55, 0.6, 0.62]);
const CARP_LIP_BAND = 6;
const CARP_SEGMENTS = 9;
const CARP_DEPTH = 0.86;
const CARP_SCALE = 1.15;

/** Head silhouette as [height, radius] rings, from inside the collar up to the lips. */
function carpProfile(mouthOpen: number): readonly Pt[] {
  return [
    [-16, 31],
    [6, 33],
    [28, 32],
    [50, 27.5],
    [70, 21],
    [85, 14.5],
    [93, 12],
    [99, 14.5 + mouthOpen * 2.5],
    [104, 12.5 + mouthOpen * 2],
    [105, 3 + mouthOpen * 8],
  ];
}

/**
 * Draws the anchor: a deadpan carp head pointing straight up out of a tailored
 * news-anchor suit collar, seated naturally behind the studio desk with no
 * UI frame around him. Flat-shaded into stepped PSX tones so he fits the hut.
 */
function drawCarpAnchor(
  ctx: CanvasRenderingContext2D,
  cx: number,
  deskY: number,
  theme: BroadcastTheme,
  severity: number,
  time: number,
): void {
  const trace = (points: readonly Pt[], dx = 0, dy = 0): void => {
    points.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(px + dx, py + dy);
      else ctx.lineTo(px + dx, py + dy);
    });
    ctx.closePath();
  };
  const poly = (points: readonly Pt[], color: string): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    trace(points);
    ctx.fill();
  };
  const box = (bx: number, by: number, bw: number, bh: number, color: string) =>
    poly(
      [
        [bx, by],
        [bx + bw, by],
        [bx + bw, by + bh],
        [bx, by + bh],
      ],
      color,
    );

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TV_WIDTH, deskY + 2);
  ctx.clip();

  const bob = Math.sin(time * 2.2) * 1.6;
  const collarY = 198 + bob;

  // --- Carp head model: yaw sway plus a backward tilt so the open mouth shows ---
  const gulp = Math.sin(time * 9) * Math.sin(time * 3.1 + 0.5);
  const mouthOpen = clamp(gulp * 0.7 + 0.45, 0, 1);
  const yaw = Math.sin(time * 0.7) * 0.22 + Math.sin(time * 1.9) * 0.05;
  const pitch = 0.42 + mouthOpen * 0.05;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const rot = (v: Vec3): Vec3 => {
    const x1 = v[0] * cosYaw + v[2] * sinYaw;
    const z1 = -v[0] * sinYaw + v[2] * cosYaw;
    return [
      x1,
      v[1] * cosPitch - z1 * sinPitch,
      v[1] * sinPitch + z1 * cosPitch,
    ];
  };
  const toScreen = (v: Vec3): Pt => [
    cx + v[0] * CARP_SCALE,
    collarY - v[1] * CARP_SCALE,
  ];
  const surface = (height: number, radius: number, angle: number): Vec3 => [
    radius * Math.sin(angle),
    height,
    radius * Math.cos(angle) * CARP_DEPTH,
  ];
  const facesViewer = (angle: number, min: number): boolean =>
    rot([Math.sin(angle), 0, Math.cos(angle)])[2] > min;

  const profile = carpProfile(mouthOpen);
  const skin = CARP_SKIN[severity > 0.7 ? 2 : severity > 0.4 ? 1 : 0];
  type Face = { pts: Pt[]; depth: number; color: string; rim: boolean };
  const faces: Face[] = [];
  for (let band = 0; band < profile.length - 1; band++) {
    const [h0, r0] = profile[band];
    const [h1, r1] = profile[band + 1];
    for (let s = 0; s < CARP_SEGMENTS; s++) {
      const a0 = (s / CARP_SEGMENTS) * Math.PI * 2;
      const a1 = ((s + 1) / CARP_SEGMENTS) * Math.PI * 2;
      const quad = [
        rot(surface(h0, r0, a0)),
        rot(surface(h0, r0, a1)),
        rot(surface(h1, r1, a1)),
        rot(surface(h1, r1, a0)),
      ];
      const n = normalize(cross(sub(quad[1], quad[0]), sub(quad[3], quad[0])));
      if (n[2] <= 0) continue;
      const light = 0.14 + 0.86 * Math.max(dot(n, CARP_LIGHT), 0);
      const palette = band >= CARP_LIP_BAND ? CARP_LIP : skin;
      faces.push({
        pts: quad.map(toScreen),
        depth: (quad[0][2] + quad[2][2]) / 2,
        color: palette[Math.min(4, Math.floor(light * 5))],
        rim: n[0] > 0.62,
      });
    }
  }
  faces.sort((a, b) => a.depth - b.depth);

  const shoulders: Pt[] = [
    [cx - 96, deskY + 2],
    [cx - 88, collarY + 21],
    [cx - 64, collarY + 7],
    [cx - 32, collarY - 2],
    [cx + 32, collarY - 2],
    [cx + 64, collarY + 7],
    [cx + 88, collarY + 21],
    [cx + 96, deskY + 2],
  ];

  // Soft studio key-light shadow thrown gently down-right behind the anchor.
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  for (const face of faces) trace(face.pts, 14, 8);
  trace(shoulders, 14, 8);
  ctx.fill();

  // --- Faceted suit: lit from the left, falling into shadow on the right ---
  poly(shoulders, SUIT[1]);
  for (const side of [-1, 1]) {
    poly(
      [
        [cx + side * 96, deskY + 2],
        [cx + side * 88, collarY + 21],
        [cx + side * 64, collarY + 7],
        [cx + side * 46, collarY + 16],
        [cx + side * 58, deskY + 2],
      ],
      side < 0 ? SUIT[2] : SUIT[0],
    );
    poly(
      [
        [cx + side * 64, collarY + 7],
        [cx + side * 32, collarY - 2],
        [cx + side * 23, collarY + 14],
        [cx + side * 46, collarY + 16],
      ],
      side < 0 ? SUIT[3] : SUIT[2],
    );
  }

  // --- The head itself, clipped at the collar so it rises out of the shirt ---
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TV_WIDTH, collarY + 7);
  ctx.clip();
  for (const face of faces) {
    poly(face.pts, face.color);
    if (face.rim) {
      ctx.globalAlpha = 0.2;
      poly(face.pts, theme.rimTint);
      ctx.globalAlpha = 1;
    }
  }
  // Open gullet inside the lip ring.
  const [holeH, holeR] = profile[profile.length - 1];
  const hole: Pt[] = [];
  for (let s = 0; s < CARP_SEGMENTS; s++) {
    const a = (s / CARP_SEGMENTS) * Math.PI * 2;
    hole.push(toScreen(rot(surface(holeH, holeR, a))));
  }
  poly(hole, "#14060a");

  // Gill covers: a ")"-shaped seam up each cheek, behind the eyes.
  ctx.lineWidth = 2.8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = skin[0];
  for (const side of [-1, 1]) {
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const angle = side * (1.05 + Math.sin(t * Math.PI) * 0.3);
      const height = 2 + t * 34;
      if (!facesViewer(angle, 0.05)) {
        drawing = false;
        continue;
      }
      const [px, py] = toScreen(rot(surface(height, 33.4, angle)));
      if (drawing) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      drawing = true;
    }
    ctx.stroke();
  }

  // Barbels droop from the corners of the lips.
  const twitch = Math.sin(time * 5) * 2;
  ctx.strokeStyle = skin[1];
  ctx.lineWidth = 3.2;
  for (const angle of [-1.1, -0.55, 0.55, 1.1]) {
    if (!facesViewer(angle, 0.1)) continue;
    const [bx, by] = toScreen(rot(surface(93, 12.5, angle)));
    const dir = Math.sign(angle);
    const reach = Math.abs(angle) > 1 ? 1 : 0.6;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + dir * 10 * reach, by + 7 * reach);
    ctx.lineTo(bx + dir * (13 + twitch) * reach, by + 20 * reach);
    ctx.stroke();
  }

  // Bulging eyes on the sides of the head, staring blankly at the teleprompter.
  const blinking = (time * 0.3) % 1 > 0.94;
  for (const side of [-1, 1]) {
    const angle = side * 0.86;
    const normal = normalize([Math.sin(angle), 0.3, Math.cos(angle)]);
    if (rot(normal)[2] < 0.08) continue;
    const across = normalize(cross([0, 1, 0], normal));
    const upward = cross(normal, across);
    const center = surface(60, 27.5, angle);
    const onEye = (u: number, v: number, lift: number): Pt =>
      toScreen(
        rot([
          center[0] + normal[0] * lift + across[0] * u + upward[0] * v,
          center[1] + normal[1] * lift + across[1] * u + upward[1] * v,
          center[2] + normal[2] * lift + across[2] * u + upward[2] * v,
        ]),
      );
    const disc = (radius: number, lift: number, from = 0, to = Math.PI * 2) => {
      const out: Pt[] = [];
      for (let i = 0; i <= 8; i++) {
        const a = from + ((to - from) * i) / 8;
        out.push(onEye(Math.cos(a) * radius, Math.sin(a) * radius, lift));
      }
      return out;
    };
    poly(disc(12.5, 1.5), skin[0]);
    if (blinking) {
      poly(disc(11, 3.5), skin[1]);
      continue;
    }
    poly(disc(10.5, 3.5), "#e8cf62");
    poly(disc(5.6, 4.4), "#07080c");
    poly(
      [
        onEye(-3.6, 3.6, 4.8),
        onEye(-0.4, 3.6, 4.8),
        onEye(-0.4, 0.4, 4.8),
        onEye(-3.6, 0.4, 4.8),
      ],
      "#ffffff",
    );
    if (severity > 0.4) {
      const cut = Math.asin(severity > 0.7 ? 0.05 : 0.45);
      poly(disc(11.2, 4.8, cut, Math.PI - cut), skin[1]);
    }
  }
  ctx.restore();

  // --- Shirt, collar, lapels, classic broadcast tie, lapel mic and pocket square ---
  poly(
    [
      [cx - 28, collarY],
      [cx + 28, collarY],
      [cx, collarY + 48],
    ],
    "#e9f0fb",
  );
  poly(
    [
      [cx, collarY + 2],
      [cx + 28, collarY],
      [cx, collarY + 48],
    ],
    "#bccbe0",
  );
  for (const side of [-1, 1]) {
    poly(
      [
        [cx + side * 36, collarY - 4],
        [cx + side * 7, collarY + 7],
        [cx + side * 20, collarY + 17],
      ],
      side < 0 ? "#f6f9ff" : "#c9d6ea",
    );
    poly(
      [
        [cx + side * 34, collarY - 2],
        [cx + side * 23, collarY + 14],
        [cx + side * 5, deskY + 2],
        [cx + side * 18, deskY + 2],
        [cx + side * 39, collarY + 25],
        [cx + side * 46, collarY + 12],
      ],
      side < 0 ? SUIT[3] : SUIT[1],
    );
  }
  poly(
    [
      [cx - 7, collarY + 6],
      [cx + 7, collarY + 6],
      [cx + 5, collarY + 15],
      [cx - 5, collarY + 15],
    ],
    theme.tieColor,
  );
  poly(
    [
      [cx - 5, collarY + 15],
      [cx + 5, collarY + 15],
      [cx + 9, collarY + 42],
      [cx, collarY + 51],
      [cx - 9, collarY + 42],
    ],
    theme.tieColor,
  );
  // Subtle diagonal gold stripe on the news anchor's silk tie
  poly(
    [
      [cx - 6, collarY + 25],
      [cx + 6, collarY + 21],
      [cx + 7, collarY + 25],
      [cx - 7, collarY + 29],
    ],
    "rgba(229, 188, 92, 0.55)",
  );
  poly(
    [
      [cx, collarY + 15],
      [cx + 5, collarY + 15],
      [cx + 9, collarY + 42],
      [cx, collarY + 51],
    ],
    "rgba(0, 0, 0, 0.28)",
  );
  // Crisp pocket square and small clip-on lapel mic
  poly(
    [
      [cx + 50, collarY + 29],
      [cx + 68, collarY + 29],
      [cx + 61, collarY + 21],
      [cx + 56, collarY + 25],
    ],
    "#eef3fc",
  );
  box(cx - 34, collarY + 23, 5, 6, "#06080d");
  ctx.restore();
}

/**
 * Draws the picture inside the OTS board: plain broadcast charts and
 * diagrams in thick strokes, with no labels too small to read across the room.
 */
function drawBroadcastGraphic(
  ctx: CanvasRenderingContext2D,
  kind: NewsGraphic,
  x: number,
  y: number,
  w: number,
  h: number,
  time: number,
): void {
  ctx.fillStyle = "#e9edf3";
  ctx.fillRect(x, y, w, h);

  const px = x + 22;
  const py = y + 14;
  const pw = w - 44;
  const ph = h - 28;
  const cx = x + w / 2;
  const cy = y + h / 2;

  const inkNavy = "#193866";
  const inkRed = "#c41e26";
  const inkSlate = "#5d6f86";
  const paleTrack = "#c4cedb";

  /** A plain standing person: a round head on a block body. */
  const person = (fx: number, fy: number, size: number, ink: string) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(fx, fy - size * 0.72, size * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(fx - size * 0.3, fy - size * 0.42, size * 0.6, size * 0.62);
  };

  /** A thick arrow from one point to another, with a solid head. */
  const arrow = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    width: number,
    ink: string,
  ) => {
    const angle = Math.atan2(by - ay, bx - ax);
    const head = width * 1.8;
    const tx = bx - Math.cos(angle) * head;
    const ty = by - Math.sin(angle) * head;
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(
      tx + Math.cos(angle + Math.PI / 2) * head * 0.7,
      ty + Math.sin(angle + Math.PI / 2) * head * 0.7,
    );
    ctx.lineTo(
      tx + Math.cos(angle - Math.PI / 2) * head * 0.7,
      ty + Math.sin(angle - Math.PI / 2) * head * 0.7,
    );
    ctx.closePath();
    ctx.fill();
  };

  switch (kind) {
    case "talks": {
      // Two delegations facing each other across a long table.
      ctx.fillStyle = inkSlate;
      ctx.fillRect(cx - 74, cy + 8, 148, 10);
      ctx.fillRect(cx - 66, cy + 18, 8, 20);
      ctx.fillRect(cx + 58, cy + 18, 8, 20);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 44, cy + 2, 26, 6);
      ctx.fillRect(cx + 18, cy + 2, 26, 6);
      for (const side of [-1, 1]) {
        person(cx + side * 98, cy + 26, 44, inkNavy);
        person(cx + side * 68, cy + 18, 30, inkSlate);
      }
      break;
    }

    case "border": {
      // A fence along the ground, with a gate and a guard post in the gap.
      const ground = py + ph;
      ctx.fillStyle = inkSlate;
      ctx.fillRect(px, ground, pw, 4);
      ctx.fillStyle = inkNavy;
      for (let fx = px; fx <= px + pw; fx += 18) {
        if (Math.abs(fx - cx) < 30) continue;
        ctx.fillRect(fx, py + 10, 5, ph - 10);
      }
      ctx.fillRect(px, py + 22, cx - 30 - px, 4);
      ctx.fillRect(px, py + 46, cx - 30 - px, 4);
      ctx.fillRect(cx + 30, py + 22, px + pw - cx - 30, 4);
      ctx.fillRect(cx + 30, py + 46, px + pw - cx - 30, 4);
      ctx.fillStyle = inkSlate;
      ctx.fillRect(cx - 20, py + 24, 40, ph - 24);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 12, py + 32, 24, 14);
      break;
    }

    case "broken": {
      // A building with a crack running through it.
      ctx.fillStyle = inkNavy;
      ctx.beginPath();
      ctx.moveTo(cx - 78, cy - 18);
      ctx.lineTo(cx, cy - 40);
      ctx.lineTo(cx + 78, cy - 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - 74, cy - 14, 148, 54);
      ctx.fillStyle = "#e9edf3";
      for (const offset of [-56, -24, 8, 40]) {
        ctx.fillRect(cx + offset, cy - 4, 14, 22);
      }
      ctx.strokeStyle = inkRed;
      ctx.lineWidth = 6;
      ctx.lineJoin = "miter";
      ctx.beginPath();
      ctx.moveTo(cx + 6, cy - 40);
      ctx.lineTo(cx - 8, cy - 14);
      ctx.lineTo(cx + 10, cy + 6);
      ctx.lineTo(cx - 6, cy + 24);
      ctx.lineTo(cx + 4, cy + 40);
      ctx.stroke();
      break;
    }

    case "crowd": {
      // A crowd of people, with a big red arrow pointing them at you.
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          person(
            px + 14 + col * 24 + (row % 2) * 12,
            py + 26 + row * 22,
            24,
            row === 1 ? inkNavy : inkSlate,
          );
        }
      }
      arrow(px + 146, cy, px + pw, cy, 16, inkRed);
      break;
    }

    case "plan": {
      // A page with lines blacked out, and a big red question mark.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px + 10, py - 6, 104, ph + 12);
      ctx.strokeStyle = inkSlate;
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 10, py - 6, 104, ph + 12);
      const lines = [70, 52, 80, 38, 64, 76];
      lines.forEach((lw, i) => {
        ctx.fillStyle = i === 1 || i === 4 ? "#0a0f17" : paleTrack;
        ctx.fillRect(px + 22, py + 4 + i * 11, lw, 7);
      });
      ctx.fillStyle = inkRed;
      ctx.font = `900 92px ${FONT_DISPLAY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", px + pw - 44, cy + 4);
      break;
    }

    case "target": {
      // Crosshairs over a group of people.
      person(cx - 34, cy + 30, 40, inkSlate);
      person(cx, cy + 34, 46, inkNavy);
      person(cx + 34, cy + 30, 40, inkSlate);
      ctx.strokeStyle = inkRed;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy - 2, 34, 0, Math.PI * 2);
      ctx.stroke();
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * 22, cy - 2 + dy * 22);
        ctx.lineTo(cx + dx * 48, cy - 2 + dy * 48);
        ctx.stroke();
      }
      break;
    }

    case "arrows": {
      // Arrows from every side, all pointing the blame at one place.
      ctx.fillStyle = inkNavy;
      ctx.beginPath();
      ctx.arc(px + pw - 24, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      arrow(px, py, px + pw - 52, cy - 10, 10, inkRed);
      arrow(px, cy, px + pw - 48, cy, 10, inkRed);
      arrow(px, py + ph, px + pw - 52, cy + 10, 10, inkRed);
      break;
    }

    case "strings": {
      // A puppet hanging from a control bar.
      ctx.fillStyle = inkNavy;
      ctx.fillRect(cx - 54, py - 4, 108, 8);
      ctx.fillRect(cx - 4, py - 10, 8, 20);
      ctx.strokeStyle = inkRed;
      ctx.lineWidth = 2;
      const hands: readonly Pt[] = [
        [cx - 30, cy + 10],
        [cx, cy - 6],
        [cx + 30, cy + 10],
      ];
      [-50, 0, 50].forEach((dx, i) => {
        ctx.beginPath();
        ctx.moveTo(cx + dx, py + 4);
        ctx.lineTo(hands[i][0], hands[i][1]);
        ctx.stroke();
      });
      person(cx, cy + 34, 48, inkSlate);
      ctx.fillStyle = inkSlate;
      ctx.fillRect(cx - 30, cy + 8, 16, 6);
      ctx.fillRect(cx + 14, cy + 8, 16, 6);
      break;
    }

    case "camera": {
      // A film clapperboard beside a person under a studio light.
      const bx = px + 6;
      const by = cy - 18;
      ctx.fillStyle = inkNavy;
      ctx.fillRect(bx, by, 100, 52);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(-0.22);
      ctx.fillRect(0, -18, 100, 16);
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(8 + i * 24, -18);
        ctx.lineTo(20 + i * 24, -18);
        ctx.lineTo(12 + i * 24, -2);
        ctx.lineTo(0 + i * 24, -2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bx + 10, by + 14, 60, 6);
      ctx.fillRect(bx + 10, by + 28, 40, 6);

      const lx = px + pw - 44;
      ctx.fillStyle = "rgba(196, 132, 20, 0.28)";
      ctx.beginPath();
      ctx.moveTo(lx - 8, py - 6);
      ctx.lineTo(lx + 8, py - 6);
      ctx.lineTo(lx + 40, py + ph);
      ctx.lineTo(lx - 40, py + ph);
      ctx.closePath();
      ctx.fill();
      person(lx, py + ph, 46, inkRed);
      break;
    }

    case "advance": {
      // Red arrows pushing across a border line.
      const line = cx - 10;
      ctx.fillStyle = inkSlate;
      for (let dy = py - 6; dy < py + ph + 6; dy += 14) {
        ctx.fillRect(line - 2, dy, 4, 8);
      }
      const creep = (time * 4) % 10;
      for (const [row, reach] of [
        [cy - 22, 0.8],
        [cy, 1],
        [cy + 22, 0.7],
      ]) {
        arrow(
          px,
          row,
          px + Math.round(pw * reach) - 10 + creep,
          row,
          12,
          inkRed,
        );
      }
      break;
    }

    case "mirror": {
      // A face in a frame, measured line by line, beside a score bar.
      ctx.fillStyle = inkNavy;
      ctx.fillRect(px + 4, py - 8, 100, ph + 16);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px + 12, py, 84, ph);
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 12, py, 84, ph);
      ctx.clip();
      person(px + 54, py + ph - 4, 78, inkSlate);
      ctx.restore();
      ctx.fillStyle = inkRed;
      for (const dy of [14, 30, 46]) {
        ctx.fillRect(px + 20, py + dy, 68, 3);
        ctx.fillRect(px + 20, py + dy - 4, 3, 11);
        ctx.fillRect(px + 85, py + dy - 4, 3, 11);
      }
      // The score: five blocks, two of them lit.
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i >= 3 ? inkRed : paleTrack;
        ctx.fillRect(
          px + 132 + i * 20,
          py + 18 + (4 - i) * 8,
          14,
          ph - 26 - (4 - i) * 8 + 8,
        );
      }
      break;
    }

    case "weight": {
      // A dumbbell over bathroom scales with the needle in the red.
      ctx.fillStyle = inkSlate;
      ctx.fillRect(cx - 74, py + 6, 148, 10);
      ctx.fillStyle = inkNavy;
      for (const side of [-1, 1]) {
        ctx.fillRect(cx + side * 62 - 9, py - 8, 18, 38);
        ctx.fillRect(cx + side * 86 - 7, py - 2, 14, 26);
      }
      ctx.fillRect(cx - 62, py + 38, 124, 46);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 44, py + 46, 88, 22);
      ctx.fillStyle = paleTrack;
      for (let tick = -36; tick <= 36; tick += 12) {
        ctx.fillRect(cx + tick - 1, py + 46, 3, 8);
      }
      ctx.fillStyle = inkRed;
      ctx.fillRect(cx + 22, py + 46, 22, 5);
      ctx.fillRect(cx + 30, py + 46, 5, 22);
      break;
    }

    case "plate": {
      // A plate with a knife and fork, and a warning sign on it.
      ctx.fillStyle = inkSlate;
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx, cy, 39, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = inkNavy;
      ctx.fillRect(cx - 78, py - 2, 7, ph + 4);
      for (const dx of [-88, -78, -68]) ctx.fillRect(cx + dx, py - 2, 5, 26);
      ctx.fillRect(cx - 88, py + 22, 25, 6);
      ctx.fillRect(cx + 70, py - 2, 8, ph + 4);
      ctx.fillRect(cx + 78, py - 2, 8, 38);
      ctx.fillStyle = inkRed;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 30);
      ctx.lineTo(cx + 30, cy + 22);
      ctx.lineTo(cx - 30, cy + 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 4, cy - 12, 8, 18);
      ctx.fillRect(cx - 4, cy + 10, 8, 7);
      break;
    }

    case "chart": {
      // A price climbing in steps, then a red arrow straight down.
      ctx.fillStyle = inkSlate;
      ctx.fillRect(px, py - 6, 4, ph + 10);
      ctx.fillRect(px, py + ph, pw, 4);
      ctx.strokeStyle = inkNavy;
      ctx.lineWidth = 8;
      ctx.lineJoin = "miter";
      ctx.beginPath();
      ctx.moveTo(px + 12, py + ph - 10);
      ctx.lineTo(px + 52, py + 44);
      ctx.lineTo(px + 76, py + 54);
      ctx.lineTo(px + 118, py + 16);
      ctx.lineTo(px + 138, py + 24);
      ctx.lineTo(px + 162, py - 2);
      ctx.stroke();
      arrow(px + 166, py, px + 206, py + ph - 4, 12, inkRed);
      break;
    }

    case "pad": {
      // A game controller with a crack through it.
      ctx.fillStyle = inkNavy;
      ctx.fillRect(cx - 70, cy - 26, 140, 44);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + side * 62, cy + 14, 28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 68, cy - 8, 26, 8);
      ctx.fillRect(cx - 59, cy - 17, 8, 26);
      for (const [dx, dy] of [
        [50, -12],
        [66, -2],
        [50, 8],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = inkRed;
      ctx.lineWidth = 6;
      ctx.lineJoin = "miter";
      ctx.beginPath();
      ctx.moveTo(cx + 8, cy - 40);
      ctx.lineTo(cx - 8, cy - 14);
      ctx.lineTo(cx + 10, cy + 2);
      ctx.lineTo(cx - 4, cy + 22);
      ctx.lineTo(cx + 6, cy + 40);
      ctx.stroke();
      break;
    }

    case "pin": {
      // A crowd of visitors under one big map pin.
      for (let col = 0; col < 8; col++) {
        person(
          px + 14 + col * 29,
          py + ph + 2 - (col % 2) * 8,
          26,
          col % 3 === 0 ? inkNavy : inkSlate,
        );
      }
      ctx.fillStyle = inkRed;
      ctx.beginPath();
      ctx.arc(cx, py + 12, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 20, py + 24);
      ctx.lineTo(cx + 20, py + 24);
      ctx.lineTo(cx, py + 56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e9edf3";
      ctx.beginPath();
      ctx.arc(cx, py + 12, 9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "paw": {
      // A paw print on a phone that is recording.
      ctx.fillStyle = inkNavy;
      ctx.fillRect(cx - 44, py - 10, 88, ph + 20);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 36, py - 2, 72, ph + 4);
      ctx.fillStyle = inkSlate;
      ctx.beginPath();
      ctx.arc(cx, cy + 14, 19, 0, Math.PI * 2);
      ctx.fill();
      for (const [dx, dy] of [
        [-22, -8],
        [-8, -22],
        [8, -22],
        [22, -8],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = inkRed;
      ctx.beginPath();
      ctx.arc(cx + 78, py + 8, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 92, py - 2, 30, 6);
      ctx.fillRect(cx - 92, py - 2, 6, 24);
      ctx.fillRect(cx - 92, py + ph - 2, 30, 6);
      ctx.fillRect(cx - 92, py + ph - 20, 6, 24);
      break;
    }

    case "phones": {
      // One person in the middle, and phones filming from both sides.
      person(cx, py + ph + 2, 62, inkSlate);
      for (const side of [-1, 1]) {
        for (const [dx, dy] of [
          [64, 2],
          [98, 30],
        ]) {
          const fx = cx + side * dx - 13;
          ctx.fillStyle = inkNavy;
          ctx.fillRect(fx, py + dy, 26, 42);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(fx + 4, py + dy + 5, 18, 26);
          ctx.fillStyle = inkRed;
          ctx.beginPath();
          ctx.arc(fx + 13, py + dy + 18, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
  }
}

function fitWrappedSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  startSize: number,
  minSize: number,
  fontFamily: string,
  weight: string,
): number {
  for (let size = startSize; size >= minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    if (wrapLines(ctx, text, maxWidth, maxLines + 1).length <= maxLines) {
      return size;
    }
  }
  return minSize;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line === "" ? word : `${line} ${word}`;
    if (ctx.measureText(next).width > maxWidth && line !== "") {
      lines.push(line);
      if (lines.length >= maxLines) return lines;
      line = word;
    } else {
      line = next;
    }
  }
  if (line !== "" && lines.length < maxLines) {
    lines.push(line);
  }
  return lines;
}

function drawStatic(
  ctx: CanvasRenderingContext2D,
  amount: number,
  time: number,
): void {
  const seed = Math.floor(time * 18);
  const strips = Math.floor(amount * 14);
  for (let i = 0; i < strips; i++) {
    const r1 = fract(Math.sin((seed + i * 19.3) * 127.1) * 43758.5453);
    const r2 = fract(Math.sin((seed + i * 47.7) * 311.7) * 43758.5453);
    const y = Math.floor(r1 * TV_HEIGHT);
    const h = 2 + Math.floor(r2 * 6);
    ctx.fillStyle =
      r2 > 0.5
        ? `rgba(180, 205, 225, ${(amount * 0.16).toFixed(2)})`
        : `rgba(8, 10, 16, ${(amount * 0.34).toFixed(2)})`;
    ctx.fillRect(0, y, TV_WIDTH, h);
  }
}

function fract(x: number): number {
  return x - Math.floor(x);
}

const NAVY = "#13285A";
const NEWS_WHITE = "#F3F3F6";
const NEWS_RED = "#FE2C55";

/**
 * A CASE FILES card: the same CH 4 graphics as the news, for a real case
 * where a feed or a fake moved an election. Labels name the tactic, never a
 * side.
 */
function drawCaseFile(
  ctx: CanvasRenderingContext2D,
  card: CaseFile,
  pip: readonly [number, number],
  time: number,
): void {
  const W = TV_WIDTH;
  const H = TV_HEIGHT;
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, H);
  // Channel bug and segment name.
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(24, 22, 70, 34);
  ctx.fillStyle = "#fff";
  ctx.font = `bold 24px ${FONT_DISPLAY}`;
  ctx.textBaseline = "middle";
  ctx.fillText("CH 4", 32, 40);
  ctx.font = `bold 26px ${FONT_DISPLAY}`;
  ctx.fillText("CASE FILES", 108, 40);
  // Pips.
  for (let i = 0; i < pip[1]; i++) {
    ctx.beginPath();
    ctx.arc(W - 40 - (pip[1] - 1 - i) * 22, 40, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < pip[0] ? NEWS_WHITE : "rgba(243,243,246,0.25)";
    ctx.fill();
  }
  // Where, then the year in its own red box.
  ctx.fillStyle = NEWS_WHITE;
  ctx.font = `bold 30px ${FONT_NEWS}`;
  ctx.fillText(card.place, 24, 92);
  const yearX = 24 + ctx.measureText(card.place).width + 16;
  ctx.font = `bold 24px ${FONT_NEWS}`;
  const yearW = ctx.measureText(card.year).width + 16;
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(yearX, 76, yearW, 32);
  ctx.fillStyle = "#fff";
  ctx.fillText(card.year, yearX + 8, 93);

  // Big number in a white box, with its label under it.
  ctx.fillStyle = NEWS_WHITE;
  ctx.fillRect(24, 118, 300, 140);
  ctx.fillStyle = NAVY;
  ctx.textAlign = "center";
  let bigSize = 86;
  ctx.font = `bold ${bigSize}px ${FONT_DISPLAY}`;
  while (bigSize > 48 && ctx.measureText(card.big).width > 276) {
    bigSize -= 2;
    ctx.font = `bold ${bigSize}px ${FONT_DISPLAY}`;
  }
  ctx.fillText(card.big, 174, 190);
  ctx.textAlign = "left";
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(24, 258, 300, 34);
  ctx.fillStyle = "#fff";
  let labelSize = 22;
  ctx.font = `bold ${labelSize}px ${FONT_NEWS}`;
  while (labelSize > 14 && ctx.measureText(card.label).width > 282) {
    labelSize -= 1;
    ctx.font = `bold ${labelSize}px ${FONT_NEWS}`;
  }
  ctx.fillText(card.label, 34, 276);

  // Two bars in a white panel on the right, or a few words where the case
  // has no two numbers to compare.
  ctx.fillStyle = NEWS_WHITE;
  ctx.fillRect(344, 118, 272, 174);
  const grow = Math.min(1, (time % 6) / 0.8);
  if (card.bars !== null) {
    card.bars.forEach(([label, value], i) => {
      const x = 380 + i * 120;
      const h = 120 * value * grow;
      ctx.fillStyle = i === 1 ? NEWS_RED : NAVY;
      ctx.fillRect(x, 268 - h, 72, h);
      ctx.fillStyle = NAVY;
      ctx.font = `bold 16px ${FONT_NEWS}`;
      ctx.fillText(label, x, 282);
    });
  } else {
    const lines = (card.note ?? []).slice(0, 3);
    let size = 30;
    ctx.font = `bold ${size}px ${FONT_NEWS}`;
    while (
      size > 18 &&
      lines.some((line) => ctx.measureText(line).width > 222)
    ) {
      size -= 2;
      ctx.font = `bold ${size}px ${FONT_NEWS}`;
    }
    const step = size + 12;
    const top = 205 - ((lines.length - 1) * step) / 2;
    ctx.fillStyle = NEWS_RED;
    ctx.fillRect(362, top - step / 2 - 6, 6, lines.length * step + 2);
    ctx.fillStyle = NAVY;
    lines.forEach((line, i) => {
      ctx.fillText(line, 380, top + i * step);
    });
  }

  // Tactic chips.
  let chipX = 24;
  ctx.font = `bold 18px ${FONT_NEWS}`;
  for (const chip of card.chips) {
    const w = ctx.measureText(chip).width + 24;
    ctx.strokeStyle = NEWS_RED;
    ctx.lineWidth = 3;
    ctx.strokeRect(chipX, 310, w, 34);
    ctx.fillStyle = NEWS_RED;
    ctx.fillText(chip, chipX + 12, 328);
    chipX += w + 12;
  }

  // Ticker, one fact at a time with a red bar between, and the source.
  ctx.fillStyle = NEWS_WHITE;
  ctx.fillRect(0, 368, W, 44);
  ctx.font = `bold 20px ${FONT_NEWS}`;
  const GAP = 40;
  const tickerWidth = card.ticker.reduce(
    (sum, fact) => sum + ctx.measureText(fact).width + GAP,
    0,
  );
  const offset = tickerWidth > W - 20 ? (time * 90) % tickerWidth : 0;
  const drawCrawl = (startX: number): void => {
    let x = startX;
    card.ticker.forEach((fact, i) => {
      ctx.fillStyle = NAVY;
      ctx.fillText(fact, x, 391);
      x += ctx.measureText(fact).width + GAP / 2;
      // Between facts, and between the last and the first again when it crawls.
      if (offset > 0 || i < card.ticker.length - 1) {
        ctx.fillStyle = NEWS_RED;
        ctx.fillRect(x - 3, 378, 6, 24);
      }
      x += GAP / 2;
    });
  };
  drawCrawl(20 - offset);
  if (offset > 0) drawCrawl(20 - offset + tickerWidth);
  ctx.font = `bold 14px ${FONT_NEWS}`;
  ctx.fillStyle = "rgba(243,243,246,0.55)";
  ctx.fillText("SOURCE", 24, 440);
  const sourceX = 24 + ctx.measureText("SOURCE").width + 12;
  ctx.font = `bold 18px ${FONT_NEWS}`;
  ctx.fillStyle = NEWS_WHITE;
  ctx.fillText(card.source, sourceX, 440);

  // Optional stamp.
  if (card.stamp !== null) {
    ctx.save();
    ctx.translate(470, 210);
    ctx.rotate(-0.16);
    ctx.font = `bold 30px ${FONT_DISPLAY}`;
    const w = ctx.measureText(card.stamp).width + 30;
    // On its own paper, so it reads over a red bar too.
    ctx.fillStyle = "rgba(243, 243, 246, 0.92)";
    ctx.fillRect(-w / 2, -26, w, 52);
    ctx.strokeStyle = NEWS_RED;
    ctx.lineWidth = 5;
    ctx.strokeRect(-w / 2, -26, w, 52);
    ctx.fillStyle = NEWS_RED;
    ctx.textAlign = "center";
    ctx.fillText(card.stamp, 0, 1);
    ctx.restore();
    ctx.textAlign = "left";
  }
}

/** How many steps the rabbit hole has. */
const PUSH_STEPS = 5;

/**
 * A new push step, as a full-screen headline card: the step number big,
 * five pips for how deep you are, the step's headline in large type (the
 * TV can be across the room), and where you started.
 */
function drawPushCard(ctx: CanvasRenderingContext2D, push: TvPush): void {
  const W = TV_WIDTH;
  const H = TV_HEIGHT;
  ctx.fillStyle = "#14070b";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  // Channel bug and segment name.
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(24, 22, 70, 34);
  ctx.fillStyle = "#fff";
  ctx.font = `bold 24px ${FONT_DISPLAY}`;
  ctx.fillText("CH 4", 32, 40);
  ctx.font = `bold 26px ${FONT_DISPLAY}`;
  ctx.fillText("RABBIT HOLE", 108, 40);

  // The step, big, and five pips beside it.
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(24, 82, 196, 124);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = `bold 96px ${FONT_DISPLAY}`;
  ctx.fillText(`${push.step}/${PUSH_STEPS}`, 122, 146);
  ctx.textAlign = "left";
  for (let i = 0; i < PUSH_STEPS; i++) {
    ctx.fillStyle = i < push.step ? NEWS_RED : "rgba(243,243,246,0.22)";
    ctx.fillRect(244 + i * 74, 168, 62, 38);
  }
  ctx.fillStyle = NEWS_WHITE;
  ctx.font = `bold 26px ${FONT_NEWS}`;
  ctx.fillText(
    push.step === PUSH_STEPS ? "THE BOTTOM" : "ONE STEP DEEPER",
    244,
    112,
  );

  // The headline itself.
  const size = fitWrappedSize(
    ctx,
    push.title,
    W - 48,
    3,
    60,
    34,
    FONT_NEWS,
    "bold",
  );
  ctx.font = `bold ${size}px ${FONT_NEWS}`;
  ctx.fillStyle = NEWS_WHITE;
  wrapLines(ctx, push.title, W - 48, 3).forEach((line, i) => {
    ctx.fillText(line, 24, 260 + i * size * 1.1);
  });

  // Where you started.
  if (push.from !== null) {
    ctx.fillStyle = "rgba(243,243,246,0.12)";
    ctx.fillRect(0, 404, W, 52);
    ctx.fillStyle = "rgba(243,243,246,0.75)";
    ctx.font = `bold 22px ${FONT_NEWS}`;
    ctx.fillText(`YOU STARTED AT: ${push.from}`, 24, 430);
  }
}

/** After the card: a small red bug in the corner says which step you are on. */
function drawPushBug(ctx: CanvasRenderingContext2D, step: number): void {
  const w = 104;
  const h = 46;
  const x = TV_WIDTH - w - 18;
  const y = 18;
  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.font = `bold 34px ${FONT_DISPLAY}`;
  ctx.fillText(`${step}/${PUSH_STEPS}`, x + w / 2, y + h / 2 + 1);
  ctx.textAlign = "left";
}

/** Opening finale bridge card linking your own session to the real-world CASE FILES. */
function drawSessionBridge(
  ctx: CanvasRenderingContext2D,
  bridge: TvSessionBridge,
  time: number,
): void {
  const W = TV_WIDTH;
  const H = TV_HEIGHT;
  ctx.fillStyle = "#0b111c";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = NEWS_RED;
  ctx.fillRect(0, 0, W, 62);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `bold 26px ${FONT_DISPLAY}`;
  ctx.fillText("YOUR SESSION", 24, 32);

  const pulse = Math.floor(time * 2) % 2 === 0;
  ctx.fillStyle = pulse ? "#fff" : "rgba(255,255,255,0.5)";
  ctx.textAlign = "right";
  ctx.font = `bold 22px ${FONT_DISPLAY}`;
  ctx.fillText("NEXT: REAL CASES", W - 24, 32);

  ctx.textAlign = "left";
  ctx.fillStyle = "#8ce4f2";
  ctx.font = `bold 34px ${FONT_DISPLAY}`;
  ctx.fillText("WHAT YOUR FEED DID", 24, 122);

  ctx.font = `bold 23px ${FONT_NEWS}`;
  bridge.labels.slice(0, 4).forEach((label, i) => {
    const y = 198 + i * 64;
    ctx.fillStyle = "rgba(140,228,242,0.14)";
    ctx.fillRect(24, y - 24, W - 48, 48);
    ctx.fillStyle = NEWS_WHITE;
    ctx.fillText(label, 40, y, W - 80);
  });
}
