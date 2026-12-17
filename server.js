import { files } from "./files.js";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 5173,
  fetch(request) {
    const path =
      decodeURIComponent(new URL(request.url).pathname.slice(1)) ||
      "index.html";
    return files.includes(path)
      ? new Response(Bun.file(path))
      : new Response("Missing", { status: 404 });
  },
});
console.log(server.url.href);
