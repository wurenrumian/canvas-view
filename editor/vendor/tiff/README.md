UTIF 3.1.0 and pako 1.0.11

Copied unmodified from the npm packages (`UTIF.js`, `dist/pako.min.js`). Both
are MIT (see `LICENSE-utif` and `LICENSE-pako`). Classic scripts: load `pako`
first, then `UTIF`; `UTIF.decode`/`decodeImage`/`toRGBA8` read uncompressed,
LZW, Deflate and JPEG TIFFs. Only the first page of a multi-page TIFF is shown.
