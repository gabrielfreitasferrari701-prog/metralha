// Publique somente os arquivos do site e interrompa o build se faltar um módulo.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const assets = ['admin.html', 'admin.webmanifest', 'index.html', 'parcelamento.html', 'site.webmanifest', 'styles.css', 'ui.css', 'storefront.css', 'redesenho.css'];
const modules = fs.readdirSync('js').filter(name => name.endsWith('.js'));
for (const entry of ['js/app.js', 'js/storefront.js', 'js/parcelamento.js']) fs.accessSync(entry);
for (const name of modules) {
  const file = path.join('js', name);
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(file) });
  const imports = fs.readFileSync(file, 'utf8').matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.\.?\/[^'"]+)['"]/g);
  for (const [, specifier] of imports) fs.accessSync(path.join('js', specifier));
  assets.push(file);
}
fs.mkdirSync('public/js', { recursive: true });
for (const file of assets) fs.copyFileSync(file, path.join('public', file));
console.log(assets.length + ' arquivos do Metralha preparados.');
