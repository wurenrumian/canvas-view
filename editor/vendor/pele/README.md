Pele 1.13.0 (MIT, https://github.com/obsidianmd/pele)

`pele.js` is the full ESM build, copied unmodified from the npm package
(`dist/pele.js`). It includes every diagram type, has no runtime dependencies,
and renders synchronously to SVG. `LICENSE` is the upstream MIT license.

Pele targets Mermaid 12.1.0 syntax with its own layout and visual style; it has
no ELK layout. The viewer calls `render(text, { fontFamily, fontFamilyMono })`
and writes Orca's colours into the SVG root as `--pele-*` variables, because an
SVG shown through an `<img>` cannot see the page's CSS variables.
