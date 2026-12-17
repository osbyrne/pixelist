import { renderer, type Frame, type Job } from "./pixels";

let render: ReturnType<typeof renderer>;
self.onmessage = ({ data }: MessageEvent<Job | ImageData>) => {
  if (data instanceof ImageData) {
    render = renderer(data);
    return;
  }
  const { cols, rows, method, sat, id } = data;
  const result = render(cols, rows, method, sat);
  self.postMessage({ id, result } satisfies Frame, {
    transfer: [result.buffer],
  });
};
