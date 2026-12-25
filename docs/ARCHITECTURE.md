# Rendering architecture

The studio is a buildless application. Python serves an exact asset allowlist on loopback; it has no upload endpoint, database, account, or external integration. The browser owns configuration, workers, frame presentation and local downloads.

`core.js` preserves the original deterministic Whitted renderer and its nine tests. The studio uses its vector operations, sphere and slab intersections. `geometry.js` adds two-sided Moller–Trumbore triangles, stable closest-hit tie breaking, median BVHs and a 12-bin centroid surface-area heuristic. `studio.js` creates four original procedural scenes and implements camera rays, the sampling stream, light transport and display transform.

## Transport estimator

Materials are a mixture of Lambert diffuse and an ideal tinted mirror. “Copper”, “cobalt”, “chalk” and “graphite” are descriptive palette presets, not measured conductor/dielectric optical constants. The mixture probability is the mirror weight; either sampled branch multiplies throughput by its RGB color. Diffuse directions use the cosine-weighted hemisphere distribution.

At every non-emissive hit, a point is uniformly sampled on a downward-facing rectangle. The direct-light estimator is:

`throughput × (1 − mirror) × albedo × emitted radiance × cos(surface) × cos(light) × light area / (π × squared distance)`

A visibility query excludes the sampled emitter and ends just before it. Diffuse continuations that hit this emitter contribute no second emission estimate; camera and ideal-mirror paths may see it. This is next-event estimation with disjoint treatment of direct diffuse and specular paths, **not** multiple importance sampling. The environment has no direct-light sampler, so its contribution comes from continuation rays only.

After four surface hits, Russian roulette uses `min(0.95, max(throughput))`; surviving throughput is divided by survival probability. A configurable maximum of 1–10 surface hits still truncates paths. The renderer therefore has finite-depth bias, and more samples only reduce Monte Carlo error at the chosen depth. It has no refractive transport, texture filtering, motion blur, denoiser or GPU backend.

## Reproducibility and presentation

A deterministic random stream is derived from `(seed, pixel index, sample index)`. No shared sequential generator spans pixels, tiles or frames. Each sample is accumulated in Float64 linear RGB, in ascending sample order per pixel. Reinhard tone mapping and the piecewise sRGB transfer function are applied only after averaging; the legacy renderer's gamma transform remains unchanged in its reference tests.

`worker.js` renders twelve-row tiles and transfers display buffers. A completed frame transfers the HDR accumulation back to the main thread for exposure changes and PFM exports. Exposure changes do not retrace. PNG exports contain only pixels, without the inspector or controls. The report binds its exact configuration to a SHA-256 of displayed RGBA bytes. The PFM is little-endian RGB Float32 with bottom-to-top rows and no exposure or tone mapping.

Scene changes increment a revision, terminate any render/comparison workers, and disable completed exports. Worker callbacks must match the current revision. A failed import keeps the existing configuration. Import version `ray-room/studio-v2` has an exact field allowlist and bounded dimensions, samples, path depth, light and camera values. The v1 reference renderer remains runnable through `core.js`, but v1 configuration files are not silently reinterpreted by the new studio.

## Acceleration and measurement

BVHs bound finite sculpture primitives; the infinite floor and rectangular emitter are analytic tests outside the tree. SAH evaluates twelve centroid bins on each nondegenerate axis. Small leaves and degenerate centroid sets terminate recursion. Median splitting is a separately selectable alternative. The builders use ordinary object arrays, not a flattened SIMD layout.

The live comparison uses one small 32×24, 2-sample frame per method, at up to five hits. It requires exact equality of both linear RGB and display hashes. Timing includes geometry/BVH construction and is not a stable hardware benchmark. The retained script uses a warmup and three measured runs per method. Median wins these small workloads. For Arc, it has a cheaper build despite more primitive tests; for Array, it also has fewer primitive tests than SAH. These observations do not establish superiority on other scenes.

## Numerical boundaries

The examples use a bounded coordinate scale. Triangle determinants and ray offsets use fixed epsilons, not a general watertight error-bound scheme. Meshes are flat shaded; seam/shared-edge robustness is not a production CAD guarantee. Scalar JavaScript numbers are IEEE-754 doubles, but native-endian linear buffer hashes are compared only within each process/platform; cross-platform evidence compares geometry with tolerance. All assets are generated locally, with no arbitrary mesh parser or untrusted shader execution.

## Odd socks

`socks/laundry.cpp` is a separate path tracer. Each sock is a signed distance field (two capsules blended, extruded and rounded, with knit and ribs as small displacements), sphere traced inside its bounding cylinder. Light is carried in fifteen 20 nm bands. The result for a pixel is how much of each band gets from the window to the camera, so relighting is a weighted sum: `XYZ = Σ transport[band] × Σ(lamp × observer in that band)`. `--check` tests that no step can pass through a sock, that energy is conserved, and that bands stay independent.

`socks/light.js` does the colour: band weights, CIELAB, CIEDE2000 and a Bradford adaptation set to 88%, so a little of each lamp's colour is left in. Against 5 nm sums, the fifteen bands are at most 1.14 CIEDE2000 units out (the spiky shop tube) and under 0.5 for daylight and the bulb.
