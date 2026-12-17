import { expect, test } from "bun:test";
import { animationGrid } from "./grid";
import { renderer } from "./pixels";
import { grid, initial } from "./model";

function row(values: number[]) {
  const data = new Uint8ClampedArray(values.flatMap((v) => [v, 0, 0, 255]));
  return renderer({
    width: values.length,
    height: 1,
    data,
    colorSpace: "srgb",
  });
}

test("sampling cache changes with grid and method, including even medians", () => {
  const render = row([0, 10, 20, 250]);
  expect(render(1, 1, "average", 1)[0]).toBe(70);
  expect(render(1, 1, "median", 1)[0]).toBe(15);
  expect(render(2, 1, "median", 1)[8]).toBe(135);
  expect([...render(2, 1, "median", 0).slice(8, 12)]).toEqual([
    29, 29, 29, 255,
  ]);
});

test("histogram median handles a gap between the middle samples", () => {
  const render = row([...Array(20).fill(10), ...Array(20).fill(200)]);
  expect(render(1, 1, "median", 1)[0]).toBe(105);
});

test("the slider and loop preserve aspect ratio and reach both endpoints", () => {
  for (const [width, height] of [
    [1, 1],
    [371, 89],
    [89, 371],
  ]) {
    const m = { ...initial, width, height };
    expect(animationGrid(width, height, 0)).toEqual([1, 1]);
    expect(animationGrid(width, height, 25)).toEqual([width, height]);
    for (let i = 0; i <= 25; i++) {
      const frame = animationGrid(width, height, i);
      expect(frame).toEqual(animationGrid(width, height, 50 - i));
      const { cols, rows } = grid(m, Math.max(...frame));
      expect(frame).toEqual([cols, rows]);
    }
  }
});
