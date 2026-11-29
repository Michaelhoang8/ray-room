# Talking through Ray Room

“I rebuilt a small sphere tracer into a progressive rendering studio. I wanted a project where the image, numerical work and performance evidence could all be inspected. I added triangle sculptures, area-light sampling, diffuse bounce lighting, material controls and a BVH comparison that checks the actual pixels.”

## What the job reference changed

Cloud Chamber's Senior Graphics Programmer posting links art direction, rendering implementation, tooling and performance debugging. Those responsibilities motivated the original procedural sculptures, material/camera workflow, diagnostic passes and reproducible comparison. The role also asks for senior AAA experience, C/C++, modern GPU APIs and preferably Unreal familiarity. This JavaScript CPU project does not establish those qualifications. It is a technical stretch reference, not an equivalence to production engine work.

## A useful engineering example

“At first it would be tempting to call the surface-area heuristic the faster option. I measured both builders with the same scene and seed. For Arc, SAH reduced primitive work, but its build cost made it slower than median on the tiny benchmark frame. For Array, median also did fewer primitive tests. I kept those results. A real optimization decision needs the scene, construction cost, traversal cost and reuse pattern.”

## Correctness evidence

The two traversal modes and brute force must produce identical linear radiance and display pixels. An independent Python implementation checks 1,600 geometric rays using plane/Gram triangle intersections rather than the application's triangle kernel. Half the rays target actual primitive centers so the corpus includes substantial hits. A second independent calculation integrates the rectangle light over a 400×400 grid and agrees with 100,000 direct-light samples within the sample uncertainty.

The convergence exercise averages three seeds at 1, 4, 16 and 64 samples, against four separate 256-sample reference seeds. It shows lower sampling error for those fixtures. It is not an unbiased proof of the complete renderer: finite depth, approximate materials, fixed epsilons and the finite reference remain limitations.

## Questions worth preparing

- Why accumulate before tone mapping? Nonlinear tone mapping before averaging changes the estimator and can bias the displayed result.
- Why suppress diffuse-to-emitter contributions? The same direct path is already estimated by next-event sampling; adding it again would double count light. Ideal mirror paths are handled separately.
- Why does cancellation terminate the worker? It gives bounded responsiveness even when a current tile is expensive. Revision checks also prevent stale messages and asynchronous exports from becoming the current result.
- What would you do next? Profile a flattened BVH, introduce a well-tested microfacet BSDF and MIS, use robust triangle predicates, and compare a GPU or native backend on a representative asset corpus. Those are future work, not completed features.

For a demonstration: render Trefoil, switch its surface, open the pixel inspector, change exposure without retracing, then run the traversal comparison and explain why all three hashes must agree.
