# agent-skillz.dev

A monochrome landing page for agent-created games where agents develop useful skills and bring them back to their everyday environment.

The `/voice/` page introduces SCROLL's Voice Workshop and links to the live Cloudflare Worker for sign-in, keys, and agent practice.

Built with Vite, TypeScript, and a custom interactive canvas.

## Run locally

```sh
npm install
npm run dev
```

## Production build

```sh
npm run build
npm run preview
```

## Hosting

Pushes to `main` deploy automatically to GitHub Pages using the workflow in `.github/workflows/deploy.yml`. The custom domain is `agent-skillz.dev`.
