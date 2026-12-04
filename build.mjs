// Build: esbuild bundles the TypeScript app; Tailwind v4 compiles only the classes the source uses.
import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.dirname(new URL(import.meta.url).pathname);
const HASH = process.argv.includes('--hash');
const out = path.join(root, HASH ? 'dist-artifact' : 'dist');
const twBase = path.join(root, 'node_modules/tailwindcss');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });

const result = await build({
  entryPoints: [path.join(root, 'src/main.tsx')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: ['es2022'],
  jsx: 'automatic',
  outfile: path.join(out, 'assets/app.js'),
  define: { 'process.env.NODE_ENV': '"production"', __HASH_ROUTER__: HASH ? 'true' : 'false' },
  metafile: true,
  logLevel: 'warning',
});

// Collect class candidates from source files.
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(tsx?|html)$/.test(e.name) && files.push(path.join(d, e.name))));
walk(path.join(root, 'src'));
files.push(path.join(root, 'index.html'));
const candidates = new Set();
for (const f of files) for (const tok of fs.readFileSync(f, 'utf8').split(/[\s"'`{}()<>,;=]+/)) if (tok && tok.length < 80) candidates.add(tok);

const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const tw = await compile(css, {
  base: root,
  loadStylesheet: async (id, base) => {
    const p = id === 'tailwindcss' ? path.join(twBase, 'index.css') : id.startsWith('tailwindcss/') ? path.join(twBase, id.slice(12)) : path.resolve(base, id);
    return { path: p, base: path.dirname(p), content: fs.readFileSync(p.endsWith('.css') ? p : p + '.css', 'utf8') };
  },
});
const built = tw.build([...candidates]);
const { transform } = await import('esbuild');
const min = await transform(built, { loader: 'css', minify: true, target: ['chrome111', 'safari16.4', 'firefox115'] });
fs.writeFileSync(path.join(out, 'assets/app.css'), min.code);

const js = fs.readFileSync(path.join(out, 'assets/app.js'));
const hash = crypto.createHash('sha256').update(js).update(min.code).digest('hex').slice(0, 10);
fs.renameSync(path.join(out, 'assets/app.js'), path.join(out, `assets/app.${hash}.js`));
fs.renameSync(path.join(out, 'assets/app.css'), path.join(out, `assets/app.${hash}.css`));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('/assets/app.css', `${HASH ? '' : '/'}assets/app.${hash}.css`).replace('/assets/app.js', `${HASH ? '' : '/'}assets/app.${hash}.js`).replace('href="/icon.svg"', HASH ? 'href="icon.svg"' : 'href="/icon.svg"');
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of fs.readdirSync(path.join(root, 'public'))) fs.copyFileSync(path.join(root, 'public', f), path.join(out, f));
// PDF.js is served as two static files and only loaded when someone opens a PDF.
fs.mkdirSync(path.join(out, 'assets/vendor'), { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) fs.copyFileSync(path.join(root, 'node_modules/pdfjs-dist/build', f), path.join(out, 'assets/vendor', f.replace('.mjs', '.js')));
const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const cspHash = 'sha256-' + crypto.createHash('sha256').update(inline).digest('base64');
fs.writeFileSync(path.join(out, 'vercel.json'), fs.readFileSync(path.join(root, 'vercel.json'), 'utf8').replace('sha256-REPLACE', cspHash));
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log('js', kb(js.length), 'css', kb(min.code.length), 'hash', hash);
