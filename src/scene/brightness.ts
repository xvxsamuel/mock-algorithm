export const DEFAULT_BRIGHTNESS = 50;

// Match the test patches to the final display curve. Black stays black.
export function displayGamma(brightness: number) {
  return 2 ** ((DEFAULT_BRIGHTNESS - brightness) / 100);
}
