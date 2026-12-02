import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const fromApp = createRequire(resolve('package.json'));
await build({
  entryPoints: process.argv.slice(2), bundle: true, packages: 'external', platform: 'node', format: 'esm',
  target: 'node24', outdir: 'dist', outExtension: { '.js': '.mjs' }, sourcemap: true, logLevel: 'info',
  plugins: [{ name: 'workspace-source', setup(build) {
    build.onResolve({ filter: /^@darb\// }, args => ({ path: fromApp.resolve(args.path) }));
  } }],
});
