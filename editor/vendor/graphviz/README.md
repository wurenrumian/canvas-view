Graphviz (via @viz-js/viz 3.31.0)

`viz.js` is the ESM build of `@viz-js/viz`, which compiles Graphviz 16.1.0 to
WebAssembly and embeds the wasm as binary in the script (no separate `.wasm`
file, no network). MIT wrapper, Graphviz itself EPL-1.0:

- https://github.com/mdaines/viz-js (MIT)
- https://gitlab.com/graphviz/graphviz (EPL-1.0)

API used by the viewer: `instance().render(dot, { format: 'svg' })`.
