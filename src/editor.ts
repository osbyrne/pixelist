import { attachGlass } from "./liquid-glass";
import { Effect, Queue, Stream } from "effect";
import { Subscription } from "effect/ui";
import { Msg, grid, type Message, type State } from "./model";
import type { Frame, Job } from "./pixels";
import type { VideoEvent, VideoJob } from "./video.worker";
import { animationGrid } from "./grid";

function download(blob: Blob, name: string, suffix: string) {
  const link = document.createElement("a");
  link.download = name.replace(/\.[^.]+$/, "") + suffix;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return link.href;
}

function connect(send: (m: Message) => void) {
  const canvas = document.querySelector<HTMLCanvasElement>("#preview")!;
  const ctx = canvas.getContext("2d")!;
  const video = document.querySelector("video")!;
  const stage = document.getElementById("stage")!;
  const upload = document.querySelector<HTMLInputElement>("#upload")!;
  const events = new AbortController();
  const { signal } = events;
  const worker = new Worker(new URL("./pixels.worker.ts", import.meta.url), {
    type: "module",
  });
  let source: ImageData,
    rendered: ImageData | undefined,
    pending: Job | undefined;
  let revision = 0,
    busy = false,
    loading = 0,
    frame = 0,
    original = false;
  let encoder: Worker | undefined;
  function fit() {
    const scale = Math.min(
      (stage.clientWidth * 0.94) / canvas.width,
      (stage.clientHeight * 0.9) / canvas.height,
    );
    for (const target of [canvas, video]) {
      target.style.width = canvas.width * scale + "px";
      target.style.height = canvas.height * scale + "px";
    }
  }
  const observer = new ResizeObserver(fit);
  observer.observe(stage);
  attachGlass(document.getElementById("dock")!, signal);
  function stop() {
    cancelAnimationFrame(frame);
    video.pause();
    video.hidden = true;
    canvas.hidden = false;
  }
  function play(url: string) {
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    const end = () => {
      stop();
      send(Msg.Tick({ axis: 0 }));
    };
    video.onended = end;
    video.onplaying = () => {
      canvas.hidden = true;
      video.hidden = false;
      fit();
      function tick() {
        send(
          Msg.Tick({
            axis: Math.max(
              ...animationGrid(
                canvas.width,
                canvas.height,
                video.currentTime * 20,
              ),
            ),
          }),
        );
        frame = requestAnimationFrame(tick);
      }
      cancelAnimationFrame(frame);
      tick();
    };
    video.play().catch(end);
  }
  function draw() {
    const pixels = original ? source : rendered;
    if (pixels) ctx.putImageData(pixels, 0, 0);
  }
  function dispatch() {
    if (!pending || busy) return;
    busy = true;
    worker.postMessage(pending);
    pending = undefined;
  }
  worker.onmessage = ({ data }: MessageEvent<Frame>) => {
    busy = false;
    if (data.id === revision) {
      rendered = new ImageData(data.result, canvas.width, canvas.height);
      draw();
      send(Msg.Ready());
    }
    dispatch();
  };
  worker.onerror = () => {
    busy = false;
    send(
      Msg.Error({ error: "Processing failed. Try opening a smaller image." }),
    );
  };
  function load(url: string, name: string) {
    const token = ++loading;
    return Effect.tryPromise(async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (signal.aborted || token !== loading) return;
      const scratch = document.createElement("canvas");
      scratch.width = image.naturalWidth;
      scratch.height = image.naturalHeight;
      const context = scratch.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, scratch.width, scratch.height);
      stop();
      revision++;
      pending = undefined;
      source = pixels;
      rendered = undefined;
      canvas.width = source.width;
      canvas.height = source.height;
      fit();
      worker.postMessage(source);
      send(Msg.Loaded({ name, width: source.width, height: source.height }));
    }).pipe(
      Effect.catch(() =>
        Effect.sync(() => {
          if (token === loading && !signal.aborted)
            send(
              Msg.Error({
                error:
                  "Couldn’t read this image. Open a JPEG, PNG or WebP to continue.",
              }),
            );
        }),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
        }),
      ),
      Effect.runFork,
    );
  }
  const open = (file?: File) => {
    if (file) load(URL.createObjectURL(file), file.name);
  };
  upload.addEventListener(
    "change",
    () => {
      open(upload.files?.[0]);
      upload.value = "";
    },
    { signal },
  );
  document.addEventListener("paste", (e) => open(e.clipboardData?.files[0]), {
    signal,
  });
  document.addEventListener(
    "dragover",
    (e) => {
      e.preventDefault();
      send(Msg.Drag({ active: true }));
    },
    { signal },
  );
  document.addEventListener(
    "dragleave",
    (e) => {
      if (!e.relatedTarget) send(Msg.Drag({ active: false }));
    },
    { signal },
  );
  document.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      send(Msg.Drag({ active: false }));
      open(e.dataTransfer?.files[0]);
    },
    { signal },
  );
  const demo = "Maarten van Heemskerck.jpeg";
  load("/" + demo, demo);
  return {
    dispose() {
      events.abort();
      observer.disconnect();
      worker.terminate();
      encoder?.terminate();
      stop();
    },
    render(m: State) {
      stop();
      original = false;
      draw();
      const { cols, rows } = grid(m);
      pending = {
        cols,
        rows,
        method: m.method,
        sat: m.saturation / 100,
        id: ++revision,
      };
      dispatch();
    },
    compare(show: boolean) {
      stop();
      original = show;
      draw();
    },
    png(name: string) {
      stop();
      if (!rendered) return;
      ctx.putImageData(rendered, 0, 0);
      canvas.toBlob((blob) => {
        if (blob) download(blob, name, "-pixelated.png");
        else send(Msg.Error({ error: "PNG export failed." }));
      });
      draw();
    },
    video(m: State) {
      stop();
      const version = revision;
      function finish(event: VideoEvent) {
        if ("progress" in event) {
          send(Msg.Progress({ value: event.progress }));
          return;
        }
        encoder?.terminate();
        encoder = undefined;
        send(Msg.Progress({ value: -1 }));
        if ("error" in event) {
          send(Msg.Error(event));
          return;
        }
        const url = download(event.mp4, m.name, "-loop.mp4");
        if (version === revision && !original) play(url);
      }
      const fail = () =>
        finish({ error: "MP4 export failed. Try a smaller image." });
      try {
        encoder = new Worker(new URL("./video.worker.ts", import.meta.url), {
          type: "module",
        });
        encoder.onerror = fail;
        encoder.onmessage = ({ data }: MessageEvent<VideoEvent>) =>
          finish(data);
        encoder.postMessage({
          image: source,
          method: m.method,
          sat: m.saturation / 100,
        } satisfies VideoJob);
      } catch {
        fail();
      }
    },
  };
}

export function editor() {
  let active: ReturnType<typeof connect> | undefined;
  const subscription = Subscription.make(
    "editor",
    Stream.callback<Message>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const id = requestAnimationFrame(() => {
            active = connect((m) => Queue.offerUnsafe(queue, m));
          });
          return id;
        }),
        (id) =>
          Effect.sync(() => {
            cancelAnimationFrame(id);
            active?.dispose();
            active = undefined;
          }),
      ).pipe(Effect.asVoid),
    ),
  );
  return {
    subscription,
    get current() {
      return active;
    },
  };
}
