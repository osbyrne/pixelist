function animationGrid(width, height, step) {
  // 25 steps each way at 50 ms per step, easing in slider space.
  const position = 1 - (1 - step / 25) ** 2;
  const long = Math.max(width, height);
  const axis = Math.round(long ** position);
  return [
    Math.max(1, Math.round(width * axis / long)),
    Math.max(1, Math.round(height * axis / long)),
  ];
}

async function encodeAnimation(render, width, height, method, saturation) {
  try {
    // H.264 requires even dimensions. Extend odd edges by one pixel.
    const w = width + width % 2;
    const h = height + height % 2;
    const config = {
      codec: w * h <= 2097152 ? "avc1.420028" : "avc1.420033",
      width: w,
      height: h,
      framerate: 20,
      bitrate: Math.min(12000000, Math.max(500000, w * h * 2)),
      avc: { format: "avc" },
    };
    if (!self.VideoEncoder || !(await VideoEncoder.isConfigSupported(config)).supported) {
      self.postMessage({ error: "This browser can’t encode H.264 at this size. Try Chrome or a smaller image." });
      return;
    }
    const { Muxer, ArrayBufferTarget } = mp4Library();
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: "avc", width: w, height: h, frameRate: 20 },
      fastStart: "in-memory",
    });
    let failure;
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => muxer.addVideoChunk(chunk, metadata),
      error: (error) => { failure = error; },
    });
    encoder.configure(config);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    for (let step = 0; step < 50; step++) {
      const grid = animationGrid(width, height, step);
      const rgba = render(...grid, method, saturation);
      ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
      if (w !== width) ctx.drawImage(canvas, width - 1, 0, 1, height, width, 0, 1, height);
      if (h !== height) ctx.drawImage(canvas, 0, height - 1, w, 1, 0, height, w, 1);
      const frame = new VideoFrame(canvas, {
        timestamp: step * 50000,
        duration: 50000,
        alpha: "discard",
      });
      encoder.encode(frame, { keyFrame: step === 0 });
      frame.close();
      if (encoder.encodeQueueSize > 3) await encoder.flush();
      if (failure) throw failure;
      self.postMessage({ progress: (step + 1) * 2 });
    }
    await encoder.flush();
    encoder.close();
    muxer.finalize();
    self.postMessage({ mp4: new Blob([target.buffer], { type: "video/mp4" }) });
  } catch (error) {
    console.error(error);
    self.postMessage({ error: "MP4 export failed. Try a smaller image." });
  }
}

function createVideoWorker() {
  const script = [mp4Library, animationGrid, encodeAnimation, pixelWorker]
    .map(String)
    .join("\n");
  const url = URL.createObjectURL(
    new Blob([script, "\npixelWorker(encodeAnimation);"], { type: "text/javascript" }),
  );
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
