import {
  add,
  cross,
  dot,
  lerp,
  mix,
  normalize,
  scale,
  sub,
  type Vec3,
} from "./math";
import { addSurface, type Mesh, type Paint } from "./mesh";

/** Cross sections for a continuous limb, palm, or garment. */
export type BodySection = {
  at: Vec3;
  width: number;
  depth: number;
};

/** A softly curved, elliptical surface. Small folds change the silhouette;
 * normals follow both the bend and taper, including the closed ring seam.
 * Ends are left open for an overlapping cuff, fingertip, or hidden body join. */
export function addBodySurface(
  mesh: Mesh,
  sections: readonly BodySection[],
  paint: Paint,
  across: Vec3 = [1, 0, 0],
  folds = 0,
  sides = 24,
  steps = 4,
): void {
  if (sections.length < 2) return;
  const samples: BodySection[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const before = sections[Math.max(0, i - 1)];
    const a = sections[i];
    const b = sections[i + 1];
    const after = sections[Math.min(sections.length - 1, i + 2)];
    // Short tangents round the joints without overshooting the phone grip.
    const distance = Math.hypot(...sub(b.at, a.at));
    const tangentA = scale(normalize(sub(b.at, before.at)), distance * 0.7);
    const tangentB = scale(normalize(sub(after.at, a.at)), distance * 0.7);
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const eased = t * t * (3 - 2 * t);
      const at = add(
        mix(a.at, b.at, eased),
        add(
          scale(tangentA, t * (1 - t) * (1 - t)),
          scale(tangentB, -t * t * (1 - t)),
        ),
      );
      samples.push({
        at,
        width: lerp(a.width, b.width, eased),
        depth: lerp(a.depth, b.depth, eased),
      });
    }
  }
  samples.push(sections[sections.length - 1]);

  let u = normalize(across);
  const rows = samples.map((sample, i) => {
    const previous = samples[Math.max(0, i - 1)].at;
    const next = samples[Math.min(samples.length - 1, i + 1)].at;
    const axis = normalize(sub(next, previous));
    const projected = sub(u, scale(axis, dot(u, axis)));
    u =
      Math.hypot(...projected) > 0.001
        ? normalize(projected)
        : normalize(
            cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]),
          );
    const v = cross(axis, u);
    const t = i / (samples.length - 1);
    return Array.from({ length: sides + 1 }, (_, j): Vec3 => {
      const angle = ((j % sides) / sides) * Math.PI * 2;
      const wrinkle =
        folds *
        Math.sin(Math.PI * t) ** 2 *
        (0.65 * Math.sin(t * Math.PI * 10 + Math.sin(angle) * 1.8) +
          0.35 * Math.sin(t * Math.PI * 17 - angle * 2));
      return add(
        sample.at,
        add(
          scale(u, Math.cos(angle) * (sample.width + wrinkle)),
          scale(v, Math.sin(angle) * (sample.depth + wrinkle)),
        ),
      );
    });
  });
  addSurface(mesh, rows, paint, false, true);
}

/** Ribbed knit with a soft lip at each end, aligned to the sleeve. */
export function addCuff(
  mesh: Mesh,
  a: Vec3,
  b: Vec3,
  radius: number,
  paint: Paint,
): void {
  const axis = normalize(sub(b, a));
  const u = normalize(
    cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]),
  );
  const v = cross(axis, u);
  const rows = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    const center = mix(a, b, t);
    const lip = Math.sin(Math.PI * t) * 0.4;
    return Array.from({ length: 49 }, (_, j): Vec3 => {
      const angle = ((j % 48) / 48) * Math.PI * 2;
      const r = radius + lip + 0.18 * Math.cos(angle * 12);
      return add(
        center,
        add(scale(u, Math.cos(angle) * r), scale(v, Math.sin(angle) * r)),
      );
    });
  });
  addSurface(mesh, rows, paint, false, true);
}
