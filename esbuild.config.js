const esbuild = require('esbuild');
const fs = require('fs');

// Carpetas de src/ que no son Lambdas (código compartido).
const NON_LAMBDA_DIRS = new Set(['common', 'shared']);

const entryPoints = fs
  .readdirSync('src', { withFileTypes: true })
  .filter((d) => d.isDirectory() && !NON_LAMBDA_DIRS.has(d.name))
  .reduce((acc, { name }) => {
    acc[`${name}/index`] = `src/${name}/index.ts`;
    return acc;
  }, {});

esbuild
  .build({
    entryPoints,
    bundle: true,
    minify: true,
    sourcemap: true,
    target: 'node24',
    platform: 'node',
    // El AWS SDK se empaqueta en el zip para fijar versiones.
    // pg-native es opcional en pg y no se usa.
    external: ['pg-native'],
    outdir: '.build',
  })
  .catch(() => process.exit(1));
