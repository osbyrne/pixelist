import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "pixelist",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const site = yield* Cloudflare.Worker("Site", {
      name: "pixelist",
      workersDev: true,
      assets: { directory: "./dist" },
    });
    return { url: site.url };
  }),
);
