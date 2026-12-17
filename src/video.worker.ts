import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { animationGrid } from "./grid";
import { renderer, type Settings } from "./pixels";
export type VideoJob = Settings & { image: ImageData };
export type VideoEvent =
  { mp4: Blob } | { progress: number } | { error: string };
const send = (event: VideoEvent) => self.postMessage(event);
self.onmessage = async ({
  data: { image, method, sat: saturation },
}: MessageEvent<VideoJob>) => {
  const { width, height } = image;
  const render = renderer(image);
  try {
    // H.264 requires even dimensions. Extend odd edges by one pixel.
    const w = width + (width % 2);
    const h = height + (height % 2);
    const config: VideoEncoderConfig = {
      codec: w * h <= 2097152 ? "avc1.420028" : "avc1.420033",
      width: w,
      height: h,
      framerate: 20,
      bitrate: Math.min(12000000, Math.max(500000, w * h * 2)),
      avc: { format: "avc" },
    };
    if (
      !self.VideoEncoder ||
      !(await VideoEncoder.isConfigSupported(config)).supported
    ) {
      send({
        error:
          "This browser can’t encode H.264 at this size. Try Chrome or a smaller image.",
      });
      return;
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: "avc", width: w, height: h, frameRate: 20 },
      fastStart: "in-memory",
    });
    let failure: DOMException | undefined;
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => muxer.addVideoChunk(chunk, metadata),
      error: (error) => {
        failure = error;
      },
    });
    encoder.configure(config);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d")!;
    for (let step = 0; step < 50; step++) {
      const grid = animationGrid(width, height, step);
      const rgba = render(...grid, method, saturation);
      ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
      if (w !== width)
        ctx.drawImage(canvas, width - 1, 0, 1, height, width, 0, 1, height);
      if (h !== height)
        ctx.drawImage(canvas, 0, height - 1, w, 1, 0, height, w, 1);
      const frame = new VideoFrame(canvas, {
        timestamp: step * 50000,
        duration: 50000,
        alpha: "discard",
      });
      encoder.encode(frame, { keyFrame: step === 0 });
      frame.close();
      if (encoder.encodeQueueSize > 3) await encoder.flush();
      if (failure) throw failure;
      send({ progress: (step + 1) * 2 });
    }
    await encoder.flush();
    encoder.close();
    muxer.finalize();
    send({ mp4: new Blob([target.buffer], { type: "video/mp4" }) });
  } catch (error) {
    console.error(error);
    send({ error: "MP4 export failed. Try a smaller image." });
  }
};
