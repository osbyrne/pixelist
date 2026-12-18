export {};

const files = [
  ...new Bun.Glob("**/*").scanSync({ cwd: "dist", onlyFiles: true }),
]
  .filter((file) => file !== "sw.js")
  .sort();
const worker = await Bun.file("sw.js").text();
const hash = new Bun.CryptoHasher("sha256").update(worker);
for (const file of files) {
  hash.update(file).update(await Bun.file(`dist/${file}`).bytes());
}
const urls = files.map((file) =>
  file === "index.html" ? "/" : "/" + encodeURI(file),
);
await Bun.write(
  "dist/sw.js",
  [
    `const version = "${hash.digest("hex")}";`,
    `const assets = ${JSON.stringify(urls)};`,
    worker,
  ].join("\n"),
);
