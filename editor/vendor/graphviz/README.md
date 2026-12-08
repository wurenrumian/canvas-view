Graphviz (via @viz-js/viz 3.31.0)

`viz.js` is the ESM build of `@viz-js/viz`, which compiles Graphviz 16.1.0 to
WebAssembly. MIT wrapper, Graphviz itself EPL-1.0:

- https://github.com/mdaines/viz-js (MIT)
- https://gitlab.com/graphviz/graphviz (EPL-1.0)

The npm build embeds the wasm as raw bytes inside a JS string, which makes the
script a binary file: Orca's plugin directory refuses those, and a text editor
cannot read it. The copy here has the bytes taken out:

- `viz.wasm` — the module, byte for byte from the embedded string
  (sha256 `b113d594ef25f4da9d12e83f7f1550f00aae8e8fa911ebc4c4417ec1293f1451`).
- `viz.js` — the same build with `findWasmBinary()` returning `null` and the
  wasm fetched from beside the script (`new URL('viz.wasm', import.meta.url)`).
  The loader uses `fetch`, falling back to an XHR for `file://` pages, which is
  how the test harness opens the viewer.

API used by the viewer: `instance().render(dot, { format: 'svg' })`.
