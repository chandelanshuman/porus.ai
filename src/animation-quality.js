// All profiles keep the same 60 fps frame budget. Lower profiles draw less.
export const animationProfiles = {
  light: { name: "light", particles: .28, pixelRatio: 1, ambientInterval: Infinity },
  balanced: { name: "balanced", particles: .62, pixelRatio: 1.25, ambientInterval: 32 },
  full: { name: "full", particles: 1, pixelRatio: 1.5, ambientInterval: 16 }
};
const levels = Object.values(animationProfiles);
const TARGET_FRAME = 1000 / 60;

export function createAnimationQuality(onChange) {
  let level = 1;
  let nextLevel = level;
  let previous = 0;
  let sampled = 0;
  let slow = 0;
  let fastWindows = 0;
  let lastDrop = -Infinity;

  function reset() {
    previous = 0;
    sampled = 0;
    slow = 0;
    fastWindows = 0;
    nextLevel = level;
  }

  function sample(now) {
    if (now === previous) return; // Multiple canvases can share one browser frame.
    const delta = now - previous;
    const valid = previous && delta < 500;
    previous = now;
    if (!valid || nextLevel !== level) return;
    sampled += 1;
    if (delta > TARGET_FRAME * 1.22) slow += 1;
    if (sampled < 60) return;

    if (slow >= 12) {
      nextLevel = Math.max(0, level - 1);
      fastWindows = 0;
    } else if (slow <= 3) {
      fastWindows += 1;
      if (fastWindows >= 2 && now - lastDrop >= 6000) nextLevel = Math.min(levels.length - 1, level + 1);
    } else {
      fastWindows = 0;
    }
    sampled = 0;
    slow = 0;
  }

  function apply(now) {
    if (level === nextLevel) return;
    if (nextLevel < level) lastDrop = now;
    level = nextLevel;
    fastWindows = 0;
    onChange(levels[level]);
  }

  return { sample, apply, reset };
}
