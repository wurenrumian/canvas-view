Vega 6.4.0, Vega-Lite 6.5.0, vega-interpreter 2.3.2

Copied from the npm packages:

- `vega.min.js` (UMD, global `vega`)
- `vega-lite.min.js` (UMD, global `vegaLite`)
- `vega-interpreter.js` (ESM; one import line changed from the bare `vega-util`
  to the local `vega-util.js`, because the plugin has no bundler)
- `vega-util.js` (a three-export shim copied from vega-util 2.1.3)

All BSD-3-Clause; see the `LICENSE-*` files.

The interpreter is required: Orca's editor frame has no `unsafe-eval`, and Vega
normally compiles expressions with `Function`. The viewer calls
`vega.parse(spec, null, { ast: true })` and passes
`vega.View(..., { expr: expressionInterpreter })`, which is the documented
CSP-compliant path.
