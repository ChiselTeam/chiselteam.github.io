# ChiselTeam website

Static organization website and documentation for Chisel and CTM. The published files live in `dist/`; there is no package manager or frontend build step. Deployment uses Python 3 to generate published release data, static HTML fallbacks, and the texture catalog. GitHub Actions refreshes the site on pushes to main and manual deployments.

## Preview locally

From the repository root:

```bash
python -m http.server 8080 --directory dist
```

Then open `http://localhost:8080`.

## Publish on GitHub Pages

1. Create or use the `ChiselTeam.github.io` repository.
2. Put these files on its `main` branch.
3. In **Settings → Pages**, set **Source** to **GitHub Actions**.
4. Push to `main`. The included workflow selects listed NeoForge releases from Modrinth for each supported Minecraft version, writes `dist/assets/data/versions.json`, refreshes matching HTML fallback text, generates the texture catalog from the 26.1.2 source branches, and publishes `dist/`. The developer loader badge is a build pin, not a tested minimum.

For a project repository instead of `ChiselTeam.github.io`, the relative links and assets will continue to work beneath the repository path.

## Content map

- `dist/index.html` — organization homepage
- `dist/projects/` — Chisel and CTM overview
- `dist/docs/players/` — installation and gameplay
- `dist/docs/modpacks/` — pack configuration and family tags
- `dist/docs/developers/` — Chisel API and contribution guidance
- `dist/docs/ctm/` — CTM models and datagen reference

## Assets

The pixel-art textures and item sprite under `dist/assets/img/` come from the ChiselTeam Chisel and CTM repositories and remain covered by those projects' GPL-3.0 licenses.
