# Block gallery

The gallery lives at `/textures/`. Its JavaScript and renderer are independent of minecraft-textures-viewer and have no third-party runtime dependencies.

## Run locally

```sh
python3 scripts/generate-textures.py
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080/textures/`. Catalog generation needs network access. Set `GITHUB_TOKEN` if you need a higher GitHub API rate limit; the Pages workflow supplies its own token.

Deployment reads Chisel's `master` branch and CTM's `main` branch. It downloads source archives, resolves blockstates and inherited models, and generates one gallery entry per base cube block. Background images, connected-texture atlases, item sprites, and other texture files are not separate gallery entries. CTM currently supplies no base blocks of its own.

The catalog includes model and animation metadata. Image URLs use fixed commit revisions and load from GitHub as needed. The generated catalog is ignored by Git and rebuilt on deployment. The textures retain their existing licenses.

## Preview

Click a block to open its 3D preview. Drag or use arrow keys to rotate, scroll or use the buttons to zoom, and choose a single block, row, column, wall, ring, or corner. Front and Reset view provide fixed camera positions. The camera keeps a stable distance while rotating.

The renderer uses WebGL perspective and depth testing, with a canvas fallback. Flat texture mode shows the block's composited front face. Animation playback applies to both views and respects reduced-motion preferences.

Supported materials include:

- Plain cube faces and inherited models with multiple full-cube layers.
- Texture references expressed as strings, aliases, or objects with a `sprite` property.
- Standard CTM, TBS, horizontal/vertical CTM, and bookshelf connections.
- Fixed 2×2, 3×3, and 4×4 multiblock atlases using CTM's world-coordinate selection.
- Independent CTM layer definitions, base/overlay materials, transparency, emissivity, and per-layer shading.
- Animation frame sizes, frame order, timing, and interpolation.

This is a block preview, not the complete Minecraft renderer. It uses the default upright block state and simplified lighting. Non-cube geometry and multipart blockstates are omitted. Random/provider-based CTM, anti-repeat algorithms, biome tinting, eldritch effects, and conditional overlays are not reproduced. Unsupported CTM kinds are labeled and display their base appearance. Connection predicates are evaluated for identical neighboring blocks; state-dependent or mixed-block arrangements are not simulated.

## Checks

```sh
node --check dist/assets/js/textures.js
node --check dist/assets/js/block-preview.js
node --check dist/assets/js/block-scene.js
node tests/block-preview.test.cjs
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'
```

`tests/preview.browser.js` is an evaluable browser function for pixel-level layer composition, transparent CTM quadrants, and animation timing. Run it on the gallery page through browser developer tools.
