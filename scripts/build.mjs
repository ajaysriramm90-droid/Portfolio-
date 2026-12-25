// Bundles src/ into dist/. The output is committed on purpose: any static host can
// serve this repository as it is, with no build step.
//
//   npm run build   one production build
//   npm run dev     local server on http://localhost:8000 that rebuilds on every request
import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';

const serve = process.argv.includes('--serve');

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: { main: 'src/main.ts', styles: 'src/styles/index.css' },
  outdir: 'dist',
  bundle: true,
  splitting: true, // the WebGL engine lands in its own chunk and loads after first paint
  format: 'esm',
  target: ['es2021', 'chrome100', 'edge100', 'firefox102', 'safari15.4'],
  chunkNames: '[name]-[hash]',
  external: ['../assets/*'],
  minify: !serve,
  sourcemap: serve,
  legalComments: 'none',
  metafile: true,
};

if (serve) {
  const ctx = await esbuild.context(options);
  const { port } = await ctx.serve({ servedir: '.', port: 8000 });
  console.log(`Serving on http://localhost:${port}`);
} else {
  await rm('dist', { recursive: true, force: true });
  const { metafile } = await esbuild.build(options);
  const report = [];
  const stamp = {};

  for (const file of Object.keys(metafile.outputs)) {
    const body = await readFile(file);
    stamp[file] = createHash('sha256').update(body).digest('hex').slice(0, 8);
    report.push([file, body.length, gzipSync(body, { level: 9 }).length]);
  }

  // Stamp a content hash on every dist/ URL in the page, so files can be cached for good.
  const html = await readFile('index.html', 'utf8');
  const stamped = html.replace(/(dist\/[\w.-]+)(\?v=\w+)?(?=")/g, (all, file) =>
    stamp[file] ? `${file}?v=${stamp[file]}` : all,
  );
  if (stamped !== html) await writeFile('index.html', stamped);

  const kb = (n) => `${(n / 1024).toFixed(1)} kB`.padStart(10);
  for (const [file, raw, gz] of report.sort((a, b) => b[1] - a[1])) {
    console.log(file.padEnd(28), kb(raw), kb(gz), 'gzip');
  }
}
