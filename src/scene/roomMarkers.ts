/** Draw in two-pixel units, at the same scale as the panel trim. */
const PIXEL = 2;
const palette = { plain: "#f3d9a8", green: "#c5dcad", red: "#f2ac91" };
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Point = readonly [number, number];
export type Marker = {
  at: Point;
  tone: keyof typeof palette;
  active: boolean;
  to?: Point;
};

const snap = (value: number) => Math.round(value / PIXEL);

/** One thin leader for a live reading. Ink beneath the line keeps it
 * legible against the window. No marks are drawn on the phone. */
export function drawMarkers(
  surface: HTMLCanvasElement,
  width: number,
  height: number,
  markers: readonly Marker[],
  phone: Rect | null,
) {
  const ctx = surface.getContext("2d");
  if (!ctx) return;
  const w = Math.ceil(width / PIXEL),
    h = Math.ceil(height / PIXEL);
  if (surface.width !== w || surface.height !== h) {
    surface.width = w;
    surface.height = h;
    surface.style.width = `${w * PIXEL}px`;
    surface.style.height = `${h * PIXEL}px`;
  }
  ctx.clearRect(0, 0, w, h);
  const ink = "#0f0f10";
  for (const { at, to, tone, active } of markers) {
    const x = snap(at[0]),
      y = snap(at[1]);
    const accent = palette[tone];
    if (to) {
      const dx = snap(to[0]) - x,
        dy = snap(to[1]) - y;
      const length = Math.max(Math.abs(dx), Math.abs(dy));
      // Take the diagonal first, meeting the panel at a right angle.
      for (const size of [3, 1]) {
        ctx.fillStyle = size === 1 ? accent : ink;
        const pad = (size - 1) / 2;
        for (let i = 0; i <= length; i++) {
          ctx.fillRect(
            x + Math.sign(dx) * Math.min(i, Math.abs(dx)) - pad,
            y + Math.sign(dy) * Math.min(i, Math.abs(dy)) - pad,
            size,
            size,
          );
        }
      }
    }
    const radius = active ? 4 : 3;
    for (let i = -radius; i <= radius; i++) {
      const span = radius - Math.abs(i);
      ctx.fillStyle = ink;
      ctx.fillRect(x - span, y + i, 2 * span + 1, 1);
      if (span > 0) {
        ctx.fillStyle = accent;
        ctx.fillRect(x - span + 1, y + i, 2 * span - 1, 1);
      }
    }
    if (active) {
      ctx.fillStyle = ink;
      ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = "#fff0d2";
      ctx.fillRect(x, y, 1, 1);
    }
  }
  if (phone)
    ctx.clearRect(
      Math.floor(phone.left / PIXEL),
      Math.floor(phone.top / PIXEL),
      Math.ceil((phone.right - phone.left) / PIXEL) + 1,
      Math.ceil((phone.bottom - phone.top) / PIXEL) + 1,
    );
}
