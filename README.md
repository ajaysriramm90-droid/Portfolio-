# Ajay Sri Ramm, portfolio

A one-page portfolio where scrolling drives everything. The portrait is printed on a block, the block opens into five layers of a full stack, and one red line runs through every section down to the email address.

It is a static site. `dist/` is committed on purpose, so any static host can serve this repository as it is, with no build step.

## Run and build

```bash
npm install
npm run dev     # http://localhost:8000, rebuilds on every request
npm run build   # writes dist/ and stamps its hashes into index.html
npm run check   # TypeScript type check
```

After changing anything in `src/`, run `npm run build` and commit `dist/` and `index.html` together. Text changes in `index.html` need no build.

## Deploy

Serve the root of the `main` branch.

- **Cloudflare Workers:** connect the repository, name the project `portfolio2` and deploy. `wrangler.jsonc` holds the settings and `.assetsignore` lists what stays off the site.
- **Cloudflare Pages or Netlify:** connect the repository, leave the build command empty and use `/` as the output directory. `_headers` sets caching and basic security headers.
- **GitHub Pages:** Settings, Pages, deploy from a branch, `main`, `/ (root)`.

All URLs in the page are relative, so it also works from a subfolder. The one exception is `og:image` in `index.html`, because sharing previews need a full address.

## Change the content

| What | Where |
| --- | --- |
| Any text, link or project | `index.html` |
| Resume | replace `assets/ajay-sri-ramm-resume.pdf` |
| Portrait | replace `assets/img/ajay-sri-ramm.webp` (900 × 1215, light background) |
| Colours and type | `src/styles/tokens.css`, and `src/gl/engine/palette.ts` for the 3D pieces |
| Sharing image and icons | `assets/img/share.jpg`, `assets/img/icon-180.png`, `favicon.svg` |

## Structure

```
index.html              all content, readable without JavaScript
src/
  main.ts               starts scrolling, text motion and the 3D world
  core/                 shared basics: scroll clock, layout switches, easing, shared moments
  ui/                   text motion: header, links, sliced headings, one score per section
  styles/               one stylesheet per section, plus short.css (phones held sideways) and plain.css (no motion, no WebGL)
  gl/
    engine/             a small WebGL2 renderer: instanced shapes, soft shadows, the line
    scene.ts            base class that ties a scene to a section of the page
    world.ts            draws only what is on screen, and only when something changed
    scenes/             one file per section
scripts/build.mjs       esbuild bundling
```

### Add or change a scene

1. Give a section `data-scene="name"`, a `data-tone`, one `[data-pin]` area and a `[data-focus]` box that marks where the subject sits.
2. Write a class in `src/gl/scenes/` that extends `Diorama`. It gets `enter`, `pinned` and `leave` from 0 to 1 and moves its pieces from those numbers alone, so scrolling back always plays in reverse.
3. Register it in `src/gl/index.ts`.
4. Set the scroll length with the section's height in its stylesheet, and `data-land` for where links to it should stop (in screens).

## Performance and accessibility

- One canvas and no 3D library. Each scene is a handful of instanced draw calls, and only the one or two scenes on screen are drawn.
- Phones and low-power devices get lighter meshes, a smaller shadow map and a lower pixel ratio. If frames still run late, the ratio drops further.
- The canvas is redrawn only when something changes, so a page at rest costs nothing.
- Text motion is prepared between frames after loading, one section at a time, so the first scroll is as smooth as the last.
- With reduced motion switched on, sections are not pinned and show their finished pictures. Without WebGL2 or JavaScript, the page is text and the portrait.
- Every link can be reached with the keyboard, and its scene moves into place when it gets focus.

## Credits

[GSAP](https://gsap.com), [Lenis](https://github.com/darkroomengineering/lenis) and the [Stack Sans](https://fonts.google.com/specimen/Stack+Sans+Notch) typefaces (SIL Open Font License, see `assets/fonts/OFL.txt`).
