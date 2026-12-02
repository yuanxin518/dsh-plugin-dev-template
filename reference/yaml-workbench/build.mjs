import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';

const nodeExe = process.execPath;

// 1. Compile Tailwind CSS (content-scanned against the client source).
const tailwindCli = 'node_modules/tailwindcss/lib/cli.js';
if (!existsSync(tailwindCli)) throw new Error('tailwindcss is not installed; run pnpm install first');
const tw = spawnSync(nodeExe, [
  tailwindCli,
  '-i', 'src/styles.css',
  '-o', 'src/tw.css',
  '--minify',
], { stdio: 'inherit' });
if (tw.status !== 0) throw new Error(`tailwind CLI failed with code ${tw.status}`);

// 2. Bundle the client; React and ReactDOM come from the host runtime.
const jsxRuntime = {
  name: 'host-jsx-runtime',
  setup(builder) {
    builder.onResolve({ filter: /^react\/jsx(?:-dev)?-runtime$/ }, () => ({ path: 'runtime', namespace: 'host-jsx' }));
    builder.onLoad({ filter: /.*/, namespace: 'host-jsx' }, () => ({
      contents: "import React from 'react';export const Fragment=React.Fragment;export function jsx(type,props,key){return React.createElement(type,key===undefined?props:{...props,key});}export const jsxs=jsx;export const jsxDEV=jsx;",
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['src/entry.jsx'],
  bundle: true,
  platform: 'browser',
  target: 'chrome120',
  format: 'cjs',
  minify: true,
  outfile: 'client.js',
  external: ['react', 'react-dom'],
  plugins: [jsxRuntime],
  loader: { '.css': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
  metafile: true,
  banner: { js: 'window.__ModuleLoader__.load({id:"@local/dsh-yaml-workbench",factory(require){const module={exports:{}};const exports=module.exports;' },
  footer: { js: 'return module.exports;}});' },
});
console.log('Built client.js; shadcn/ui + Tailwind CSS compiled and bundled, React external.');
