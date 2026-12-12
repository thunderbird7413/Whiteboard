const esbuild = require('esbuild');
const fs = require('node:fs');
fs.mkdirSync('dist', {
  recursive: true
});
esbuild.buildSync({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  outfile: 'dist/app.js',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"'
  },
  nodePaths: (process.env.NODE_PATH || '').split(require('node:path').delimiter).filter(Boolean)
});
for (const file of ['index.html', 'style.css']) fs.copyFileSync('src/' + file, 'dist/' + file);
