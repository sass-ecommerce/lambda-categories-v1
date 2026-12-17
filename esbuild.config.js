const esbuild = require('esbuild');
const fs = require('fs');

// Una Lambda por carpeta de src/functions/: .build/<función>/index.js.
const entryPoints = fs
  .readdirSync('src/functions', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .reduce((acc, { name }) => {
    acc[`${name}/index`] = `src/functions/${name}/index.ts`;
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
