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

The [converter](tools/bake-trees.mjs) checks the source revision and reads named recipes through TreeGen's Three.js API. Its first five recipes exercise a broadleaf, a conifer, a palm, a Lumina crown and a buttressed trunk. The pilot writes `pilot-trees.js` and `pilot.json` beside the checkout. The full command generates the game bank and a local `trees.json` with names, IDs, seeds, edits, original size, triangle counts and checksums. Compare per-form SHA-256 values between two runs with the same toolchain. Retain the JSON and raw exports locally. Regenerate the impostors whenever the near geometry or materials change.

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
