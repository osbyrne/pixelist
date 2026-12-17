import { rm } from "node:fs/promises";
import { files } from "./files.js";

await rm("dist", { recursive: true, force: true });
for (const path of files) {
  await Bun.write(`dist/${path}`, Bun.file(path));
}
