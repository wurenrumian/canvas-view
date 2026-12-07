nomnoml 1.7.0 and graphre 0.1.3

Copied unmodified from the npm packages (`dist/nomnoml.js`, `dist/graphre.js`).
Both are MIT (see `LICENSE-nomnoml` and `LICENSE-graphre`). The scripts are
classic UMD builds: `graphre` must load first, then `nomnoml`, which reads the
`graphre` global. The viewer calls `nomnoml.renderSvg(source)`.
