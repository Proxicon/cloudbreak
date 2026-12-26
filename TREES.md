# Authoring Cloudbreak's trees

Cloudbreak ships 33 [TreeGen Studio](https://github.com/SamG-Coder/ProcThreeTree/tree/de7c93380248a9ffa7a431aa10d6804c95d64558) species with two fixed forms and three mesh levels each. The game reads [the packed bank](src/tree-bank.js) through [the mesh decoder](src/tree-models.ts). A clean build uses the checked-in data. No editor, network connection or separate tree installation is needed to play.

## Rebuild after changing a recipe

Use Node 24 and pnpm 11.25.0. From the repository root, use a separate directory outside the project for the authoring packages, checkout and local records. The following PowerShell example assumes a new directory. If a checkout already exists, verify its revision and keep local changes intact.

```powershell
$author = Join-Path $HOME 'CloudbreakTreeAuthor'
New-Item -ItemType Directory -Path $author
$treegen = Join-Path $author 'ProcThreeTree'
git init $treegen
git -C $treegen fetch --depth=1 https://github.com/SamG-Coder/ProcThreeTree.git de7c93380248a9ffa7a431aa10d6804c95d64558
git -C $treegen checkout --detach FETCH_HEAD
pnpm --dir $author init
pnpm --dir $author add -E --ignore-scripts three@0.187.0 meshoptimizer@0.25.0
node tools/bake-trees.mjs $treegen --pilot
node tools/bake-trees.mjs $treegen
node tools/verify-trees.mjs (Join-Path $author 'trees.json')
node tools/bake-impostors.mjs
```

The [converter](tools/bake-trees.mjs) checks the source revision and reads named recipes through TreeGen's Three.js API. Its first five recipes exercise a broadleaf, a conifer, a palm, a Lumina crown and a buttressed trunk. The pilot writes `pilot-trees.js` and `pilot.json` beside the checkout. Use `--tips` in place of `--pilot` to preview the two crown attachment test species in those same files. The full command generates the game bank and a local `trees.json` with names, IDs, seeds, edits, original size, twig and triangle counts and checksums. Compare per-form SHA-256 values between two runs with the same toolchain. Retain the JSON and raw exports locally. Regenerate the impostors whenever the near geometry or materials change.

## Check the ends of branches

After reducing the wood, the converter fills the widest remaining gaps between bark and leaf bases with up to 120 tapered twigs per near tree. Each uses six triangles, inherits bark colour and follows the motion of its endpoints. Palms, the traveller’s tree and weeping willow keep their fronds or hanging sprays. No leaf moves to meet the new wood.

Inspect flowering pōhutukawa against the sky and the outer tips of European beech. The verifier samples a point 16% of the way up each textured card and checks its distance to the closest bark triangle. On the four fixed test forms, 624 of 16,909 samples originally exceeded 4% of the tree height. The corrected meshes have none above that threshold. This geometric check complements a visual review in wind, since very thin stems can still disappear at reduced resolution.

## Review a source model

For an interactive inspection, use the [offline Studio](https://github.com/SamG-Coder/ProcThreeTree/blob/de7c93380248a9ffa7a431aa10d6804c95d64558/docs/reference/downloads.md) for release 2.23.0. Verify the release checksum and open the extracted HTML in a WebGL2 browser. Choose the same preset and seed as the local record. In the [LOD inspector](https://github.com/SamG-Coder/ProcThreeTree/blob/de7c93380248a9ffa7a431aa10d6804c95d64558/docs/engines/shared-lods.md), choose Game, three mesh levels, Mesh only and One GLB with shared textures. Export the bundle. Check each scene in `model.glb` against `lod.json`, including material names, indices and normalized wind attributes. Preserve `recipe.json` for Studio edits.

The five-form export check used the GLB route. The production converter takes the same meshes and maps directly from the pinned authoring library so it can choose reductions per species and work without a browser. The library runs only on the authoring machine. The converter, packing, distant clusters and planetary treatments are original Cloudbreak code.

## What survives the conversion

- Keep the trunk base at the origin. One model unit is the near tree's height. Reuse that scale for approach and distant meshes. The two forms use different growth seeds and crown proportions. Placement and world dimensions remain the game's responsibility.
- The near level keeps branch geometry, the crown's cutout texture, two-sided leaf planes, vertex tint and weighted flexibility. It reduces wood with meshoptimizer and encodes each regular leaf as one anchor and three edge vectors. Position quantization, shared tint and normals per small leaf, and 128-pixel texture cells reduce transfer size. Both forms use the first form's colour and opacity maps. The runtime material supplies lighting, weather and sway. The editor's animated shader, normal maps and packed surface maps stay offline.
- The other levels use simpler branches and foliage patches grouped around the exported leaf positions. Palms retain selected leaflets along their actual fronds. Check silhouette, density, cutout edges, shadows, the trunk foot and motion from both sides of each switch. Use WebGPU, compatibility and WebGL along the same route.
- The first UV pair holds the wood or foliage flag and wind weight. The second samples the shared linear RGBA texture. The atlas has a leaf cell and bark cell per species followed by one patch mask. The game supplies the alpha cutoff. The decoder returns a new geometry per request. The renderer owns caching and disposal.
- The art layer has no harvest state, collision replacement or save schema. Tree appearance and detail changes are silent.

See [third-party records](THIRD-PARTY-NOTICES.txt), [TreeGen's MIT notice](public/TreeGen-LICENSE.txt) and [fflate's MIT notice](public/fflate-LICENSE.txt). Keep the separate study tables, editor language model and optional imports out of the game.

## Forest distribution

| World | Habitat | Forms |
| --- | --- | --- |
| Home | Woodland | English oak, European beech, silver birch, Scots pine |
| Home | River and reservoir banks | American sycamore, bald cypress, river red gum |
| Home | Ridges and headwaters | Norway spruce, Douglas fir, European larch |
| Home | Grassland | Bur oak, camel thorn, marula |
| Home | Coast | Pōhutukawa, Italian stone pine, date palm |
| Lumina | Exposed ridges | Tiered pine, fan tree, dragon’s blood tree |
| Lumina | Sheltered hollows | Willow, jacaranda, cedar |
| Verdara | Upper canopy | Kapok, rainbow eucalyptus, fig |
| Verdara | Sheltered stands | Banyan, loop-root tree, flowering poinciana |
| Ocean World | Dry island margins | Sea grape, coconut palm, Indian almond |
| Ocean World | Sheltered interiors | Breadfruit, Indian almond, royal palm |

Indian almond occurs on both parts of an island. Ember, Frostfall and Inferno stay treeless. The shared [placement code](src/forest.ts) tests slope and support on the actual terrain triangles. It samples neighbouring candidates across tile boundaries. A seed determines growth form, proportions and rotation. Larger specimens keep detailed silhouettes at greater distances. Habitat and canopy shade also influence the colour of the distant terrain.

## Identity and terrain changes

Solo and crew views call the same placement function. Each record has a canonical planet, seed, 4 m cell and original candidate slot. Species, camera distance and draw order are outside the key. The legacy clearing list still suppresses every stem in that cell. A hole, lost support, temporary scorch or new foundation also affects the corresponding model and its distant image. Mission sites and structures may differ by game mode. The original save format and authorisation rules still apply. Any future harvest action needs server-side eligibility and range checks against a regenerated record.

[Canopy streaming](src/canopy.ts) samples a radius of 15 tiles around the observer and retains a one-tile margin. A separate cache holds up to 64 offscreen probes for vehicle and construction checks. The renderer batches each visible form by projected size with hysteresis. The far pass uses the same form and orientation, blends three captured views and relights with normals and depth. It keeps the coarse mesh in use until the local pack is available. Only one planet's pack is resident. Turning off shadows on Low does not change the population.

### Distant capture budget

Each form gets a 7 × 7 grid of padded 40-pixel views, including the overhead direction. Four mip levels cover colour and opacity, normals and depth. The grid fits below a 4096-pixel texture limit even for Home's 32 forms. A pilot using the same oak at an oblique angle produced the following measurements. Costs include both planes and the mip chain. The overlap column compares one 48-pixel silhouette to a direct supersampled render. It cannot establish quality at every angle.

| Grid | Pixels per view | Home texture memory | Silhouette intersection over union |
| --- | --- | --- | --- |
| 7 × 7 | 40 | 25.4 MiB | 0.871 |
| 8 × 8 | 64 | 85.0 MiB | 0.854 |
| 12 × 12 | 128 | 765.0 MiB | 0.894 |

The highest resolution would require a 12,288-pixel texture. The smaller grid leaves room for terrain, water and shadows. The four local compressed packs together are about 13.2 MB.

## Reproduce the checks

Use an isolated build and the [standard project checks](README.md). Set `GAME` to the test build's loopback index URL and `WWQA` to a fresh local capture folder. Use the same URL and a different output folder for each run. The browser scripts launch disposable Edge profiles.

```powershell
node tools/verify-trees.mjs
node --test tests/tree-growth.mjs tests/forest.mjs tests/impostors.mjs
node tests/landscape.mjs
node tests/projection.mjs
node tests/props73.mjs
node tests/forest-browser.cjs native balanced
node tests/forest-browser.cjs compat balanced
node tests/forest-browser.cjs webgl balanced
node tests/forest-family.mjs
```

The solo route uses seed 2841 on Home and seeds −101 through −106 on the other worlds. Set `BASELINE=1` for the older build, `QUICK=1` for just the four forest approaches, or `MOTION=1` to record moving views. The family check uses temporary server data. Choose `FOREST_WORLD` from 0, 3, 5 and 6. To exercise rollback, serve the previous build on a second loopback port, set `PREVIOUS_GAME` to its index URL, and run `node tests/forest-save.cjs`. The test reuses a disposable context for the old, new and restored versions. Keep production profiles and family data outside these runs.

To withdraw this feature, restore the previous entry page with its matching hashed assets and workers, or revert the forest commits together. No save conversion or family data replacement is required.
