const el = (id) => document.getElementById(id);
const canvas = el("preview"),
  ctx = canvas.getContext("2d");
const size = el("sizeInput"),
  countSlider = el("count"),
  sat = el("saturation");
const worker = new Worker(
  URL.createObjectURL(
    new Blob(["(" + pixelWorker.toString() + ")()"], {
      type: "text/javascript",
    }),
  ),
);
let source,
  rendered,
  filename,
  method = "average",
  cols,
  rows,
  revision = 0,
  busy = false,
  pending,
  original = false,
  loading = 0;
function draw() {
  if (original && source) ctx.putImageData(source, 0, 0);
  else if (rendered) ctx.putImageData(rendered, 0, 0);
  el("compare").setAttribute("aria-pressed", original);
}
function dispatch() {
  if (!pending || busy) return;
  busy = true;
  worker.postMessage(pending);
  pending = null;
}
worker.onmessage = ({ data }) => {
  busy = false;
  if (data.id === revision) {
    rendered = new ImageData(data.result, canvas.width, canvas.height);
    el("download").disabled = false;
    draw();
  }
  dispatch();
};
worker.onerror = () =>
  (el("message").textContent =
    "Processing failed. Try opening a smaller image.");
function showSettings(axis) {
  if (!source) return;
  const w = canvas.width,
    h = canvas.height,
    long = Math.max(w, h);
  if (axis !== undefined) {
    const n = Math.max(1, Math.min(long, Math.round(axis)));
    cols = Math.max(1, Math.round((w * n) / long));
    rows = Math.max(1, Math.round((h * n) / long));
    countSlider.value = long === 1 ? 0 : (1000 * Math.log(n)) / Math.log(long);
    size.value = 1000 - countSlider.value;
  }
  const px = (long / Math.max(cols, rows)).toFixed(1).replace(/\.0$/, "");
  el("sizeValue").textContent = px + " px";
  el("total").textContent = (rows * cols).toLocaleString("en-US");
  el("total").title = cols + " × " + rows;
  el("percent").textContent = sat.value + "%";
  for (const [input, output] of [
    [size, "sizeValue"],
    [countSlider, "total"],
    [sat, "percent"],
  ]) {
    input.style.setProperty("--fill", (100 * input.value) / input.max + "%");
    input.setAttribute("aria-valuetext", el(output).textContent);
  }
  for (const mode of ["average", "median"])
    el(mode).setAttribute("aria-pressed", mode === method);
}
function update(axis) {
  if (!source) return;
  stopPreview();
  showSettings(axis);
  original = false;
  draw();
  el("download").disabled = true;
  pending = { cols, rows, method, sat: sat.value / 100, id: ++revision };
  dispatch();
}
function reset() {
  method = "average";
  sat.value = 100;
  update(Math.min(112, Math.max(canvas.width, canvas.height)));
}
async function load(url, name) {
  const token = ++loading;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (token !== loading) return;
    const scratch = document.createElement("canvas");
    scratch.width = image.naturalWidth;
    scratch.height = image.naturalHeight;
    const context = scratch.getContext("2d");
    context.drawImage(image, 0, 0);
    stopPreview();
    source = context.getImageData(0, 0, scratch.width, scratch.height);
    canvas.width = source.width;
    canvas.height = source.height;
    fitPreview();
    rendered = null;
    filename = name;
    el("mp4").disabled = !!videoWorker;
    el("filename").textContent = name;
    el("dimensions").textContent = source.width + " × " + source.height;
    el("message").textContent = "";
    worker.postMessage({ image: source });
    reset();
  } catch {
    if (token === loading)
      el("message").textContent =
        "Couldn’t read this image. Open a JPEG, PNG or WebP to continue.";
  } finally {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
}
function openFile(file) {
  if (file) load(URL.createObjectURL(file), file.name);
}
el("choose").onclick = () => el("upload").click();
el("upload").onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = "";
};
document.ondragover = (e) => {
  e.preventDefault();
  el("stage").classList.add("drag");
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) el("stage").classList.remove("drag");
};
document.ondrop = (e) => {
  e.preventDefault();
  el("stage").classList.remove("drag");
  openFile(e.dataTransfer.files[0]);
};
document.onpaste = (e) => openFile(e.clipboardData.files[0]);
for (const input of [size, countSlider])
  input.oninput = () => {
    const fraction =
      input === size ? 1 - size.value / 1000 : countSlider.value / 1000;
    update(Math.max(canvas.width, canvas.height) ** fraction);
  };
sat.oninput = () => update();
for (const mode of ["average", "median"])
  el(mode).onclick = () => {
    method = mode;
    update();
  };
el("restore").onclick = reset;
el("compare").onclick = () => {
  stopPreview();
  original = !original;
  draw();
};
el("download").onclick = () => {
  stopPreview();
  const name = filename;
  ctx.putImageData(rendered, 0, 0);
  canvas.toBlob((blob) => {
    if (!blob) {
      el("message").textContent = "PNG export failed.";
      return;
    }
    downloadBlob(blob, name, "-pixelated.png");
  });
  draw();
};
function downloadBlob(blob, name, suffix) {
  const link = document.createElement("a");
  link.download = name.replace(/\.[^.]+$/, "") + suffix;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return link.href;
}

let videoWorker, preview;
function stopPreview() {
  if (!preview) return;
  cancelAnimationFrame(preview.frame);
  preview.video.pause();
  preview.video.remove();
  canvas.style.visibility = "";
  showSettings(preview.axis);
  preview = null;
}
function playVideo(url) {
  const video = document.createElement("video");
  preview = { video, axis: Math.max(cols, rows) };
  video.muted = true;
  video.playsInline = true;
  video.onended = () => {
    if (preview?.video === video) stopPreview();
  };
  video.onplaying = () => {
    if (preview?.video !== video) return;
    canvas.style.visibility = "hidden";
    fitPreview();
    function tick() {
      const step = video.currentTime * 20;
      showSettings(Math.max(...animationGrid(canvas.width, canvas.height, step)));
      preview.frame = requestAnimationFrame(tick);
    }
    cancelAnimationFrame(preview.frame);
    tick();
  };
  video.src = url;
  canvas.after(video);
  video.play().catch(video.onended);
}
el("mp4").onclick = () => {
  stopPreview();
  const button = el("mp4");
  const label = button.querySelector("span");
  const name = filename;
  const version = revision;
  button.disabled = true;
  label.textContent = "Generating…";
  el("message").textContent = "";
  function finish(mp4, error) {
    videoWorker?.terminate();
    videoWorker = null;
    button.disabled = false;
    label.textContent = "Download MP4";
    if (!mp4) {
      el("message").textContent = error || "MP4 export failed. Try a smaller image.";
      return;
    }
    const url = downloadBlob(mp4, name, "-loop.mp4");
    if (version === revision && !original) playVideo(url);
  }
  try {
    videoWorker = createVideoWorker();
    videoWorker.onerror = () => finish();
    videoWorker.onmessage = ({ data }) => {
      if (data.mp4 || data.error) finish(data.mp4, data.error);
      else label.textContent = "Generating " + data.progress + "%";
    };
    videoWorker.postMessage({ image: source, method, sat: sat.value / 100 });
  } catch {
    finish();
  }
};
const demo = "Maarten van Heemskerck.jpeg";
load(demo, demo);
for (const input of [size, countSlider]) {
  input.onkeydown = (e) => {
    if (
      !source ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
    )
      return;
    e.preventDefault();
    const direction = ["ArrowRight", "ArrowUp"].includes(e.key) ? 1 : -1;
    update(Math.max(cols, rows) + (input === size ? -direction : direction));
  };
}
function fitPreview() {
  const stage = el("stage");
  const scale = Math.min(
    (stage.clientWidth * 0.94) / canvas.width,
    (stage.clientHeight * 0.9) / canvas.height,
  );
  for (const element of [canvas, preview?.video]) {
    if (!element) continue;
    element.style.width = canvas.width * scale + "px";
    element.style.height = canvas.height * scale + "px";
  }
}
new ResizeObserver(fitPreview).observe(el("stage"));
