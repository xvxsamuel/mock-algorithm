import { transformPoint, type Mat4, type Vec3 } from "./math";

/** Nearer than this to your eyes, a label is not drawn. */
const NEAR = 20;

function pointOf(element: HTMLElement): Vec3 | null {
  const parts = (element.dataset.at ?? "").split(",").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return [parts[0], parts[1], parts[2]];
}

/**
 * Puts a label from the page where a point in the hut is, the size it is
 * at that distance: an element laid out with 1 px for each unit of the hut
 * is scaled to fit. `data-at="x,y,z"` says where its middle is.
 */
export function buildLabel(
  element: HTMLElement,
  view: Mat4,
  width: number,
  height: number,
  shift: number,
  depth: number,
): void {
  const at = pointOf(element);
  if (at === null) return;
  const [x, y, z] = transformPoint(view, at);
  if (-z < NEAR) {
    element.style.visibility = "hidden";
    return;
  }
  const size = depth / -z;
  const left = (0.5 + shift) * width + x * size;
  const top = height / 2 - y * size;
  element.style.visibility = "visible";
  element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${size.toFixed(4)}) translate(-50%, -50%)`;
  element.style.transformOrigin = "0 0";
}
