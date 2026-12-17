# Pixelist

[Open Pixelist](https://pixelist.osbyrne.workers.dev) to pixelize an image and export a PNG or an animated MP4. Images are processed in the browser.

The Effect UI component in `src/main.ts` owns the settings and sends commands to the browser editor. A scoped subscription handles canvas rendering, file input, drag and drop, paste and worker messages.

Use `bun test` for sampling and animation tests. Run `bun install --frozen-lockfile` and `bun run dev` to serve the app at http://localhost:5173.

## Deployment

Pushes to main and manual runs of Deploy Pixelist publish the assets-only Cloudflare Worker defined in `alchemy.run.ts`. Vite compiles the TypeScript entry point, module workers and StyleX rules and copies static assets from `public/` into `dist/`. The workflow compares each deployed asset with the build.

GitHub Actions uses the repository variable `CLOUDFLARE_ACCOUNT_ID` and secret `CLOUDFLARE_API_TOKEN`. For a local deployment with an authenticated Alchemy profile, run `bun run deploy --profile osbyrne` followed by `bun verify.ts`.

## CI credentials

The separate [GitHub stack](stacks/github.ts) provisions the deployment token and GitHub Actions settings. Run it from a trusted machine with the personal Cloudflare profile and GitHub CLI signed in.

```sh
GITHUB_TOKEN="$(gh auth token)" bun alchemy deploy --config stacks/github.ts --profile osbyrne --stage prod --yes
```

The token can edit Workers scripts across the personal account. Keep deployment restricted to trusted changes. Each runner uses temporary local state and adopts the named Worker so it needs no access to the shared Alchemy state store. Local deployments use Cloudflare state.
