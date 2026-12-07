@jsquash/jxl 1.3.0

Copied from the npm package: `decode.js`, `utils.js`, `package.json` and
`codec/dec/` (the decoder glue and `jxl_dec.wasm`). Apache-2.0 (see `LICENSE`).
The wasm is fetched from beside the glue with `import.meta.url`, so keep the
directory layout. The encoder files are left out; the viewer only decodes.

Usage: `import decode from './vendor/jxl/decode.js'` then `await decode(buffer)`,
which resolves to ImageData-shaped `{ width, height, data }`.
