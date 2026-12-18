// One sample per 6 CSS pixels approximates the blurred image under the glass.
const step = 6;

export function attachContrast(
  dock: HTMLElement,
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  signal: AbortSignal,
) {
  const sample = document.createElement("canvas");
  const ctx = sample.getContext("2d", { willReadFrequently: true })!;
  let frame = 0;

  function update() {
    frame = 0;
    const bar = dock.getBoundingClientRect();
    const media = video.hidden ? canvas : video;
    const image = media.getBoundingClientRect();
    if (
      image.bottom <= bar.top ||
      image.top >= bar.bottom ||
      image.right <= bar.left ||
      image.left >= bar.right
    ) {
      dock
        .querySelectorAll("[data-dark]")
        .forEach((el) => el.removeAttribute("data-dark"));
      return;
    }
    const w = Math.ceil(bar.width / step);
    const h = Math.ceil(bar.height / step);
    if (sample.width !== w) sample.width = w;
    if (sample.height !== h) sample.height = h;
    ctx.fillStyle = getComputedStyle(dock.parentElement!).backgroundColor;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(
      media,
      (image.left - bar.left) / step,
      (image.top - bar.top) / step,
      image.width / step,
      image.height / step,
    );
    const { data } = ctx.getImageData(0, 0, w, h);
    const elements = dock.querySelectorAll(
      "button, input[type=range], output, label > span, #sampling, #filename, #dimensions, #message, #file-info > svg",
    );
    const changes: [Element, boolean][] = [];
    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const left = Math.max(0, Math.floor((rect.left - bar.left) / step));
      const top = Math.max(0, Math.floor((rect.top - bar.top) / step));
      const right = Math.min(w, Math.ceil((rect.right - bar.left) / step));
      const bottom = Math.min(h, Math.ceil((rect.bottom - bar.top) / step));
      let sum = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const i = (y * w + x) * 4;
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
      }
      // A small dead band prevents flicker near the switching point.
      const dark = el.hasAttribute("data-dark");
      const next = sum / ((right - left) * (bottom - top)) < (dark ? 135 : 120);
      if (dark !== next) changes.push([el, next]);
    }
    for (const [el, dark] of changes) el.toggleAttribute("data-dark", dark);
  }

  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(update);
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(dock);
  const content = new MutationObserver(schedule);
  content.observe(dock, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  signal.addEventListener("abort", () => {
    resize.disconnect();
    content.disconnect();
    cancelAnimationFrame(frame);
  });
  return schedule;
}
