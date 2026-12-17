export {};
const files = new Bun.Glob("**/*").scanSync({ cwd: "dist", onlyFiles: true });

for (const path of files) {
  const url = new URL(
    path === "index.html" ? "/" : path,
    "https://pixelist.osbyrne.workers.dev",
  );
  for (let attempt = 1; attempt <= 6; attempt++) {
    const response = await fetch(url);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (response.ok && bytes.equals(await Bun.file(`dist/${path}`).bytes()))
      break;
    if (attempt === 6) throw new Error(`Deployment mismatch at ${url}`);
    await Bun.sleep(5000);
  }
  console.log(`Verified ${path}`);
}
