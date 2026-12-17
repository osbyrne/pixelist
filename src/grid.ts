export function animationGrid(
  width: number,
  height: number,
  step: number,
): [number, number] {
  // 25 steps each way at 50 ms per step, easing in slider space.
  const position = 1 - (1 - step / 25) ** 2;
  const long = Math.max(width, height);
  const axis = Math.round(long ** position);
  return [
    Math.max(1, Math.round((width * axis) / long)),
    Math.max(1, Math.round((height * axis) / long)),
  ];
}
