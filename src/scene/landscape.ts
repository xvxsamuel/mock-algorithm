import dusk from "../assets/dusk.png";
import goldenHour from "../assets/golden-hour.png";
import { lerp, smoothstep } from "./math";

// Coordinates in the original pixel painting, shared by the title and window.
export const LANDSCAPE_WIDTH = 800;
export const LANDSCAPE_HEIGHT = 360;
const SUN_STEPS = 60;

/** Gold to coral while the sun is still above the ridge. */
export function sunsetTint(phase: number) {
  return smoothstep(0.06, 0.45, phase);
}

// The two sides of the notch behind the lake. Clip the light one pixel
// column at a time so the ridge stays sharp as it crosses the disc.
function skyline(x: number): number {
  if (x < 381) return 176 - (381 - x) * 0.62;
  if (x < 393) return 176 + (x - 381) * 1.33;
  if (x < 400) return 192 + (x - 393) * 0.57;
  if (x < 411) return 196 + (x - 400) * 0.36;
  if (x < 422) return 200 - (x - 411) * 0.5;
  return 194 - (x - 422) * 1.07;
}

function sunlight(ctx: CanvasRenderingContext2D, phase: number) {
  const x = Math.round(lerp(395, 409, phase));
  const y = 163 + Math.round(SUN_STEPS * phase);
  const light = 1 - smoothstep(0.56, 0.79, phase);
  const coral = sunsetTint(phase);
  if (!light) return;
  ctx.save();
  ctx.beginPath();
  for (let i = x - 38; i <= x + 38; i++) {
    ctx.rect(i, 100, 1, Math.round(skyline(i)) - 100);
  }
  ctx.clip();
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 38);
  glow.addColorStop(0, `hsl(${lerp(49, 37, coral)} 100% 77%)`);
  glow.addColorStop(0.35, `hsl(${lerp(39, 20, coral)} 100% 69% / 65%)`);
  glow.addColorStop(1, "#ff945200");
  ctx.globalAlpha = light * 0.76;
  ctx.fillStyle = glow;
  ctx.fillRect(x - 38, y - 38, 77, 77);

  // The wisps of cloud stay still while the sun passes behind them.
  const disc = ctx.createLinearGradient(0, y - 9, 0, y + 10);
  disc.addColorStop(0, "#fff9c6");
  disc.addColorStop(0.58, `hsl(${lerp(49, 38, coral)} 100% 77%)`);
  disc.addColorStop(1, `hsl(${lerp(43, 21, coral)} 100% 68%)`);
  ctx.fillStyle = disc;
  for (let row = -9; row <= 9; row++) {
    const half = Math.floor(Math.sqrt(90 - row * row));
    const at = y + row;
    ctx.globalAlpha = light * (at === 168 || at === 181 ? 0.42 : 1);
    ctx.fillRect(x - half, at, 2 * half + 1, 1);
  }
  ctx.globalAlpha = light * 0.65;
  ctx.fillStyle = `hsl(${lerp(43, 27, coral)} 100% 73%)`;
  ctx.fillRect(377, 168, 17, 1);
  ctx.fillRect(402, 171, 13, 1);
  ctx.fillRect(391, 182, 20, 1);
  ctx.restore();

  // Broken glints on the water, ending at the shadow of the right bank.
  ctx.save();
  ctx.fillStyle = "#ffdb8d";
  for (let i = 0; i < 13; i++) {
    const left = x - 6 + Math.round(5 * Math.sin(i * 5 + phase * 7));
    const width = Math.min(402 - left, 4 + ((i * 7) % 11));
    ctx.globalAlpha = light * (1 - i / 13) * 0.84;
    if (width > 0) ctx.fillRect(left, 230 + i * 2 + (i % 2), width, 1);
  }
  ctx.restore();
}

/** Cache the still layers between steps. WebGL only needs a new texture
 * when the sun moves by a whole pixel. */
export function createLandscape() {
  const gold = new Image();
  const pink = new Image();
  gold.src = goldenHour;
  pink.src = dusk;
  const canvas = document.createElement("canvas");
  canvas.width = LANDSCAPE_WIDTH;
  canvas.height = LANDSCAPE_HEIGHT;
  const ctx = canvas.getContext("2d");
  let previous = -1;

  return (phase: number) => {
    const step = Math.round(phase * SUN_STEPS);
    if (previous === step || !ctx || !gold.complete || !pink.complete)
      return null;
    if (!gold.naturalWidth || !pink.naturalWidth) return null;
    previous = step;
    const t = step / SUN_STEPS;
    ctx.drawImage(gold, 0, 0);
    ctx.save();
    ctx.globalAlpha = sunsetTint(t);
    ctx.drawImage(pink, 0, 0);
    ctx.restore();

    // Keep a pocket of amber around the lit windows as the mountains cool.
    ctx.save();
    const stretch = 0.6;
    ctx.scale(1, stretch);
    const fade = ctx.createRadialGradient(
      519,
      217 / stretch,
      37,
      519,
      217 / stretch,
      92,
    );
    fade.addColorStop(0, "#524e7900");
    fade.addColorStop(1, "#524e79");
    ctx.fillStyle = fade;
    ctx.globalAlpha = smoothstep(0.44, 0.98, t) * 0.86;
    ctx.globalCompositeOperation = "color";
    ctx.fillRect(0, 0, canvas.width, canvas.height / stretch);
    ctx.globalAlpha = smoothstep(0.45, 1, t) * 0.61;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillRect(0, 0, canvas.width, canvas.height / stretch);
    ctx.restore();
    sunlight(ctx, t);
    return canvas;
  };
}

/** A thin ribbon rises from the chimney cap, then the wind pulls it apart. */
export function paintSmoke(ctx: CanvasRenderingContext2D, seconds: number) {
  ctx.save();
  for (let i = 0; i < 57; i++) {
    const height = i / 57;
    const wave = i * 0.24 - seconds * 1.65;
    const bend = 5 * Math.sin(wave * 0.64) + 2 * Math.sin(wave);
    const center = 550 + height * (height * 26 + bend * 1.55);
    const wisp = 0.5 + 0.5 * Math.cos(wave);
    const width = Math.round(3 + 3 * height + wisp * (1 + 8 * height));
    const left = Math.round(center - width / 2);
    const opacity = (1 - height) ** 1.35 * (0.32 + wisp * 0.26);
    ctx.globalAlpha = opacity;
    ctx.fillStyle = "#bca9b9";
    ctx.fillRect(left, 159 - i, width, 1);
    ctx.fillStyle = "#ffd1b2";
    ctx.globalAlpha = opacity * 0.65;
    ctx.fillRect(left, 159 - i, 1 + Math.round(wisp * 1.6), 1);
  }
  ctx.restore();
}
