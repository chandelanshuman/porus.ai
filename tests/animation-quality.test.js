import { describe, expect, it } from "vitest";
import { createAnimationQuality } from "../src/animation-quality.js";

function animate(onChange) {
  const quality = createAnimationQuality(onChange);
  let time = 1;
  return {
    quality,
    frames(count, interval, apply = true) {
      for (let index = 0; index < count; index += 1) {
        time += interval;
        quality.sample(time);
        if (apply) quality.apply(time);
      }
    }
  };
}

describe("adaptive animation quality", () => {
  it("uses Light when Balanced repeatedly misses its frame budget", () => {
    const changes = [];
    const { frames } = animate(profile => changes.push(profile.name));
    frames(61, 33);
    expect(changes).toEqual(["light"]);
    frames(150, 1000 / 60);
    expect(changes).toEqual(["light"]);
  });

  it("can defer Full until a star handoff finishes", () => {
    const changes = [];
    const { frames } = animate(profile => changes.push(profile.name));
    frames(180, 1000 / 60, false);
    expect(changes).toEqual([]);
    frames(1, 1000 / 60);
    expect(changes).toEqual(["full"]);
  });

  it("does not interpret duplicate callbacks or a hidden-tab gap as dropped frames", () => {
    const changes = [];
    const { quality } = animate(profile => changes.push(profile.name));
    for (let index = 1; index <= 63; index += 1) {
      quality.sample(index * 1000);
      quality.sample(index * 1000);
      quality.apply(index * 1000);
    }
    expect(changes).toEqual([]);
  });
});
