export type Method = "average" | "median";
export type Settings = { method: Method; sat: number };
export type Job = Settings & { cols: number; rows: number; id: number };
export type Frame = { id: number; result: Uint8ClampedArray<ArrayBuffer> };
export type Render = ReturnType<typeof renderer>;

export function renderer({ width: w, height: h, data: source }: ImageData) {
  let cache: Uint8ClampedArray, key: string;
  const bins = new Uint32Array(1024);
  function median(ch: number, n: number) {
    let i = ch * 256,
      sum = 0;
    while ((sum += bins[i]) <= (n - 1) / 2) i++;
    let j = i;
    if (sum === n / 2) {
      do {
        j++;
      } while (!bins[j]);
    }
    return (i + j) / 2 - ch * 256;
  }
  function sample(cols: number, rows: number, method: Method) {
    if (cols === w && rows === h) return source;
    const colors = new Uint8ClampedArray(cols * rows * 4);
    for (let y = 0; y < rows; y++) {
      const top = Math.round((y * h) / rows),
        bottom = Math.round(((y + 1) * h) / rows);
      for (let x = 0; x < cols; x++) {
        const left = Math.round((x * w) / cols),
          right = Math.round(((x + 1) * w) / cols);
        const n = (right - left) * (bottom - top),
          p = 4 * (y * cols + x);
        if (method === "average") {
          let r = 0,
            g = 0,
            b = 0,
            a = 0;
          for (let j = top; j < bottom; j++) {
            for (let i = 4 * (j * w + left); i < 4 * (j * w + right); i += 4) {
              r += source[i];
              g += source[i + 1];
              b += source[i + 2];
              a += source[i + 3];
            }
          }
          colors[p] = r / n;
          colors[p + 1] = g / n;
          colors[p + 2] = b / n;
          colors[p + 3] = a / n;
        } else if (n <= 32) {
          const values = new Uint8Array(n);
          for (let c = 0; c < 4; c++) {
            let k = 0;
            for (let j = top; j < bottom; j++)
              for (let i = left; i < right; i++)
                values[k++] = source[4 * (j * w + i) + c];
            values.sort();
            colors[p + c] = (values[(n - 1) >> 1] + values[n >> 1]) / 2;
          }
        } else {
          bins.fill(0);
          for (let j = top; j < bottom; j++)
            for (let i = 4 * (j * w + left); i < 4 * (j * w + right); i += 4) {
              bins[source[i]]++;
              bins[256 + source[i + 1]]++;
              bins[512 + source[i + 2]]++;
              bins[768 + source[i + 3]]++;
            }
          for (let c = 0; c < 4; c++) colors[p + c] = median(c, n);
        }
      }
    }
    return colors;
  }
  return function render(
    cols: number,
    rows: number,
    method: Method,
    sat: number,
  ) {
    const next = [cols, rows, method].join();
    if (key !== next) {
      cache = sample(cols, rows, method);
      key = next;
    }
    const result = new Uint8ClampedArray(w * h * 4),
      words = new Uint32Array(result.buffer);
    for (let y = 0; y < rows; y++) {
      const start = Math.round((y * h) / rows) * w,
        end = Math.round(((y + 1) * h) / rows) * w;
      for (let x = 0; x < cols; x++) {
        const i = 4 * (y * cols + x),
          r = cache[i],
          g = cache[i + 1],
          b = cache[i + 2];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const first = start + Math.round((x * w) / cols),
          last = start + Math.round(((x + 1) * w) / cols);
        result[4 * first] = l + (r - l) * sat;
        result[4 * first + 1] = l + (g - l) * sat;
        result[4 * first + 2] = l + (b - l) * sat;
        result[4 * first + 3] = cache[i + 3];
        if (last > first + 1) words.fill(words[first], first + 1, last);
      }
      for (let j = start + w; j < end; j += w)
        words.copyWithin(j, start, start + w);
    }
    return result;
  };
}
