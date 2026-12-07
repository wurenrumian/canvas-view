ag-psd 34.2.4

Copied unmodified from the npm package (`dist/bundle.js`, the browser bundle).
MIT licensed (see `LICENSE`). It exposes the `agPsd` global; the viewer calls
`agPsd.readPsd(buffer, { skipLayerImageData: true, skipThumbnail: true })` and
shows the flattened composite (`psd.canvas`). Layer editing is not supported.
