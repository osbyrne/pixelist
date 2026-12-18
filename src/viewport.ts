export function attachViewport(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  signal: AbortSignal,
  onChange: () => void,
) {
  const pointers = new Map<number, PointerEvent>();
  let x = 0,
    y = 0,
    zoom = 1;
  let width = 0,
    height = 0;

  function apply() {
    // Keep an edge in reach even after dragging or resizing the window.
    const limitX = (stage.clientWidth + width * zoom) / 2 - 32;
    const limitY = (stage.clientHeight + height * zoom) / 2 - 32;
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    const transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    canvas.style.transform = video.style.transform = transform;
    onChange();
  }

  function fit() {
    const scale = Math.min(
      (stage.clientWidth * 0.94) / canvas.width,
      (stage.clientHeight * 0.9) / canvas.height,
    );
    width = canvas.width * scale;
    height = canvas.height * scale;
    for (const target of [canvas, video]) {
      target.style.width = width + "px";
      target.style.height = height + "px";
    }
    apply();
  }

  function reset() {
    x = y = 0;
    zoom = 1;
    fit();
  }

  function move(cx: number, cy: number, factor: number, dx = 0, dy = 0) {
    const next = Math.max(0.1, Math.min(32, zoom * factor));
    const rect = stage.getBoundingClientRect();
    const ratio = next / zoom;
    // Keep the image point beneath the mouse or pinch midpoint anchored.
    x += dx + (cx - rect.left - rect.width / 2 - x) * (1 - ratio);
    y += dy + (cy - rect.top - rect.height / 2 - y) * (1 - ratio);
    zoom = next;
    apply();
  }

  stage.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? stage.clientHeight
            : 1;
      const speed = event.ctrlKey ? 0.01 : 0.002;
      move(
        event.clientX,
        event.clientY,
        Math.exp(-event.deltaY * unit * speed),
      );
    },
    { passive: false, signal },
  );
  stage.addEventListener("dblclick", reset, { signal });

  function gesture() {
    const [a, b = a] = pointers.values();
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }

  stage.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || pointers.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, event);
      stage.style.cursor = "grabbing";
    },
    { signal },
  );
  stage.addEventListener(
    "pointermove",
    (event) => {
      if (!pointers.has(event.pointerId)) return;
      const before = gesture();
      pointers.set(event.pointerId, event);
      const after = gesture();
      const factor = before.span && after.span ? after.span / before.span : 1;
      move(before.x, before.y, factor, after.x - before.x, after.y - before.y);
    },
    { signal },
  );
  stage.addEventListener(
    "lostpointercapture",
    (event) => {
      pointers.delete(event.pointerId);
      if (!pointers.size) stage.style.cursor = "";
    },
    { signal },
  );

  const observer = new ResizeObserver(fit);
  observer.observe(stage);
  signal.addEventListener("abort", () => observer.disconnect());
  return reset;
}
