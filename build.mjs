import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'fs';
mkdirSync('www/lib', { recursive: true });
copyFileSync('node_modules/pdfjs-dist/build/pdf.min.js', 'www/lib/pdf.min.js');
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.js', 'www/lib/pdf.worker.min.js');
await build({
  entryPoints: ['src/main.js'], bundle: true, outfile: 'www/app.js', format: 'iife', target: ['chrome80'],
  minify: true, loader: { '.xlsx': 'base64' }, external: ['html2canvas', 'canvg', 'dompurify'], logLevel: 'info',
});
