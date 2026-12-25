# Canvas View (Orca plugin)

An alternative viewer for the Orca editor tab — images, SVGs and text diagrams —
with **inverted gestures**:

| Gesture | Orca's built-in viewer | This plugin |
| --- | --- | --- |
| Mouse wheel | pan | **zoom** (anchored at the pointer) |
| Trackpad two-finger scroll | pan | pan (unchanged) |
| Pinch / Ctrl+wheel | zoom | zoom |
| Drag (left button) | nothing (Alt+drag pans) | **pan** |
| Middle-drag | nothing | pan |
| Drag with Alt | pan | pan |
| Alt+wheel | — | force pan (override) |
| Double-click | fit ↔ 100% | fit ↔ 100% |
| `+` / `-` | — | zoom in / out |
| `0` or `F` | — | fit to view |
| `1` | — | actual size (100%) |
| Arrow keys | — | pan (Shift for a bigger step) |

Mouse wheel and trackpad are told apart from the shape of the wheel event: a mouse
sends one large step on its own, a trackpad sends a burst of small or horizontal
ones. Between the two the last device wins, so a single odd value cannot flip the
gesture mid-scroll. If the guess is ever wrong, `Alt+wheel` always pans and
`Ctrl`/`Cmd`+wheel always zooms.

There is no preference to set: the plugin asks for no capabilities, so the editor
only ever reads the file you open.

## Coverage

- Raster images the browser already decodes: `.png` `.apng` `.jpg` `.jpeg` `.gif`
  `.webp` `.bmp` `.ico` `.avif`
- Images decoded by the plugin: `.tif` `.tiff` (first page), `.psd` (flattened
  composite), `.jxl`, `.tga`, `.ppm` `.pgm` `.pbm` `.pnm`, `.qoi`, `.cur`, and
  `.svgz` (gzip SVG). Bitmap decoders draw straight onto the frame's canvas
  without a PNG round trip, and `.cur` / `.svgz` feed the browser's decoder, so no
  browser support for the extra formats is needed. Orca treats a file with no NUL
  byte as text and then does not offer the `bytes` editor, so the PNM extensions
  are also listed on the `text` contribution: an ASCII PNM (`P1`–`P3`) is decoded
  from the text, while a binary one (`P4`–`P6`) is read as bytes when Orca
  classifies it as binary.
- SVG: one `text` contribution. Orca matches a custom editor by file name (extension
  or exact name) only, and `contentKind` decides how the file is handed over, not
  which editor is eligible — registering `.svg` twice only added a second, identical
  "Canvas" entry to the editor's view toggle.
- Diagrams: Mermaid `.mmd` (drawn by Pele, a Mermaid-compatible renderer), Graphviz
  `.dot` `.gv`, nomnoml `.nomnoml`, Vega-Lite `.vl.json`, and Vega `.vg.json`
  `.vega.json`. Each is drawn to SVG in the frame by the copy bundled in
  `editor/vendor` and shown through the same vector path as an SVG. They share the
  one `text` contribution, so the editor toggle still lists two entries, not eight;
  Source stays one click away for editing the diagram text. `.mmd` and `.mermaid`
  are Orca's own text file types, so Orca opens those files in Source by default
  and offers Canvas in the view toggle; the other diagram extensions open in
  Canvas by default.

It takes over the **editor tab** viewer. It does not apply to images opened inside
markdown previews, the chat lightbox, image diffs, artifacts, or terminal images —
Orca has no extension point for those surfaces. A Mermaid diagram inside a Markdown
file is still drawn by Orca's preview.

## How the hand-off works

`contributes.customEditors` with `priority: "default"` replaces Orca's built-in viewer
for the listed extensions. The built-in viewer stays available in the editor's view
toggle (the choice is remembered per file), so one click switches back for the file
you are looking at. Orca always makes its own text file types (including `.mmd` and
`.mermaid`) an `option` rather than a `default`, so those files still open in Source
first.

The editor frame receives the document through `orca.document.onDidChange`:

- `content.kind === "bytes"` → raw `ArrayBuffer` + `fileType`: browser formats become
  a `blob:` URL, decoded formats draw onto the bitmap canvas
- `content.kind === "text"` → SVG markup or diagram source, turned into an SVG.
  A text document carries no `fileType`, so the viewer tells the formats apart
  from the source itself: an `<svg` root, an ASCII PNM (`P1`–`P3`) header, a JSON
  spec (Vega-Lite or Vega), a Graphviz `graph`/`digraph` header, a nomnoml `[...]`
  line, or a Mermaid diagram keyword (after optional front matter or comments)
- a decoder (`tiff`, `psd`, `jxl`, `tga`, `pnm`, `qoi`) → bitmap canvas
- `svgz` → gzip → SVG; `cur` → a patched ICO header → the browser's icon decoder
- `mmd` / `dot` / `gv` / `nomnoml` / `vl.json` / `vg.json` / `vega.json` → rendered
  to SVG markup, then the same blob

No file path or filesystem access is requested, and nothing is ever written back.
Every library is loaded from the plugin folder, never from the network.

## Save a copy

The toolbar's **Save** button hands the document to Orca's save dialog as it
arrived — the original bytes for an image, the source for a diagram — not what
the viewer drew. **PNG** exports the rendered image (from the bitmap canvas or
by rasterizing the SVG), and **SVG** exports the rendered vector markup; both
appear only when that output is available. The buttons appear only in the
desktop app, because the dialog writes on the machine running Orca; in a remote
workspace that is still your machine, so a file opened from a remote repository
saves locally. The plugin never learns the path, and Orca refuses executable or
script extensions. The suggested name uses the matched extension (`image.png`,
`diagram.mmd`), since Orca does not tell the frame the file's own name.

Orca's save dialog accepts at most 64 MiB per payload. The viewer checks that
limit before calling the host and reports a save failure as a non-blocking hint
instead of covering the image.

## Develop / install

```bash
# validate the manifest and contributions
npm run validate

# static checks for the editor entry (syntax, imports, refused code)
npm run check

# what it contributes and what access it asks for
orca plugin inspect . --json

# live reload while editing editor/viewer.html
orca plugin dev watch . --json

# the gesture harness (headless Chrome, no Orca needed)
npm test
```

Installing is a `sandboxed-ui` plugin, so Orca asks for approval: the editor reads
every file it opens. Approve only this plugin. It asks for no capabilities, so an
update never re-prompts for new access.

## Verify the gestures

`test/run-harness.mjs` loads the real `editor/viewer.html` in headless Chrome with a
mocked `orca.document`, then drives wheel, drag, keyboard, pinch, a re-sent document
and a broken file, and asserts the resulting transform. It runs six times: a
`bytes` document (PNG), a `text` SVG, a viewBox-only SVG, a Mermaid `.mmd` document,
a format matrix that loads every other supported type and checks its size, its
vector/raster path, its colours, its decoded-canvas path and PNG export, and an
edge-case run for oversized decoder headers, an SVGZ decompression bomb, the
64 MiB save limit and a failing save dialog.

```bash
node test/run-harness.mjs
```

Chrome is found at the usual install locations; set `CHROME_PATH` to override. The
Chrome profile and the generated pages live in a temporary folder and are removed
afterwards, so nothing is written into the plugin folder. The binary fixtures are
kept base64 in `test/formats-b64.json` and written into that temporary folder before
the run: the plugin directory refuses a release that bundles binary files, and only
the fixtures need those bytes. Node 22 or newer is needed: the harness talks to
Chrome over its DevTools WebSocket.

## Notes

- Zoom is clamped to 2% – 6400% of the natural size.
- A trackpad pinch reaches the page as a burst of one- or two-pixel wheel steps, and
  the whole gesture travels far less than one mouse notch. The zoom gain therefore
  rises as the step gets smaller, so a pinch lands in one gesture instead of needing
  half a dozen, while a wheel notch keeps the speed it had.
- SVG is drawn at the zoomed size instead of being stretched by a CSS transform, so
  it stays sharp at every zoom, zooming out included: the stage is only a compositor
  layer while a drag is in flight, never while the zoom changes. Raster images keep
  the transform scale, which is cheap even at 6400%. Mermaid diagrams take the same
  SVG path: Pele emits node and edge labels as SVG `<text>`, so they stay
  vector-sharp too. Graphviz, nomnoml and Vega render to the same path.
- An SVG's size comes from its `width`/`height` attributes, else its `viewBox`, so a
  drawing without explicit pixel size is not left at the browser's 300×150 default.
  Pele's and Graphviz's explicit `width`/`height` are read directly.
- Mermaid diagrams are drawn by Pele. Its palette comes from CSS variables, which the
  viewer writes into the SVG root, so a theme switch redraws the diagram. Invalid
  Mermaid shows Pele's parse error in place of the drawing.
- Pele targets Mermaid 12.1.0 syntax with its own layout and visual style, so a
  diagram can look different from mermaid.js, and `layout: elk` is not supported.
- Graphviz and nomnoml draw black line art on transparent, so they are inverted with a
  CSS filter on a dark theme; the filter is removed again on a light theme. Vega
  charts keep their own colours and get a white card background instead.
- Orca reads a file as text unless one of its first 8 KiB is a NUL byte, and only a
  binary document reaches a `bytes` editor. A binary PNM (`P4`–`P6`) without a NUL
  byte is therefore handed over as text with its bytes replaced and cannot be shown
  (an all-black `P4` is such a file); ASCII PNM (`P1`–`P3`) is decoded from the text.
- Decoded images are first-page / flattened views: a multi-page TIFF shows page one,
  and a PSD shows its composite, not its layers. Decoder output is capped at
  32768 px per side and 32 megapixels (headers are checked before allocation where
  the format exposes them, matching Orca's preview safety limits), and an SVGZ
  stays under 32 MiB after decompression; a failure is reported in the overlay.
- A press that moves 3 px or less does not pan, so clicking or a small hand jitter
  leaves the view and fitted state alone.
- Vega and Vega-Lite normally compile expressions with `Function`, which Orca's editor
  frame refuses. They run through the bundled CSP-safe interpreter (`vega.parse` with
  `{ ast: true }`), so charts still render with `unsafe-eval` off.
- When the file changes outside the editor, the viewer keeps the zoom and pan you set
  up (it only re-fits when the drawing itself changes size, or on the first load).
- The image is kept partially on screen (at least ~64 px in each axis) while panning,
  so it cannot be dragged completely out of view.
- Transparent images get a subtle checkerboard background.
- Colors follow Orca's theme through `--orca-background`, `--orca-foreground` and
  `--orca-border`.

## Third-party code

All of it is bundled under `editor/vendor` and loaded locally. Everything is copied
unmodified from the npm package except where a vendor README says otherwise (the
Vega interpreter has one import path rewritten, vega-util is a three-export shim,
and Graphviz's wasm is moved out of `viz.js` into `viz.wasm`):

- Pele 1.13.0 (MIT) — `editor/vendor/pele`
- Graphviz 16.1.0 via @viz-js/viz 3.31.0 (MIT wrapper, EPL-1.0 Graphviz) —
  `editor/vendor/graphviz`
- nomnoml 1.7.0 and graphre 0.1.3 (MIT) — `editor/vendor/nomnoml`
- Vega 6.4.0, Vega-Lite 6.5.0, vega-interpreter 2.3.2 (BSD-3-Clause) —
  `editor/vendor/vega`
- UTIF 3.1.0 and pako 1.0.11 (MIT) — `editor/vendor/tiff`
- ag-psd 34.2.4 (MIT) — `editor/vendor/psd`
- @jsquash/jxl 1.3.0 (Apache-2.0) — `editor/vendor/jxl`

Each folder has its license file and a short README.

## License

MITNC-1.0 (MIT + NO CLAUDE) — see [LICENSE](LICENSE).
