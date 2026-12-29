const {buildSync} = require('esbuild');
const fs = require('node:fs');
const config = {
  bundle: true, platform: 'browser', format: 'cjs', target: 'es2020',
  external: ['crypto', 'fs', 'os', 'child_process', 'path', 'obsidian', '@codemirror/*'], charset: 'utf8', logLevel: 'warning'
};
// The exported page must run without the host, including on file://.
const browser = buildSync({
  entryPoints:['src/share-reader.ts'], bundle:true, platform:'browser', target:'es2020',
  format:'iife', charset:'utf8', minify:true, write:false
}).outputFiles[0].text + '\n/*!\n' + fs.readFileSync('node_modules/marked/LICENSE','utf8') + '\n*/';
if (/<\/script/i.test(browser)) throw Error('Unsafe script terminator in browser bundle');
config.define = {
  SHARE_READER: JSON.stringify(browser),
  SHARE_HASH: JSON.stringify(require('node:crypto').createHash('sha256').update(browser).digest('base64')),
  SHARE_CSS: JSON.stringify(fs.readFileSync('share-reader.css','utf8'))
};
module.exports = config;
if (require.main === module) {
  const {version, id} = require('./manifest.json');
  const pkg = require('./package.json');
  if (version !== pkg.version || id !== pkg.name) throw Error('Manifest and package mismatch');
  const licenses = ['marked','@lezer/common','@lezer/highlight','@lezer/lr','@lezer/cpp','@lezer/rust']
    .map(pkg=>pkg+'\n'+fs.readFileSync('node_modules/'+pkg+'/LICENSE','utf8')).join('\n');
  buildSync({...config, entryPoints: ['src/main.ts'], outfile: 'main.js', footer: {js: '/*!\n'+licenses+'\n*/'}});
  fs.writeFileSync('styles.css', ['outline', 'preview', 'modal', 'reader', 'knowledge', 'reference', 'share'].map(name =>
    fs.readFileSync(name+'.css', 'utf8').trimEnd()+'\n').join('\n'));
}
