const {buildSync} = require('esbuild');
const fs = require('node:fs');
const config = {
  bundle: true, platform: 'browser', format: 'cjs', target: 'es2020',
  external: ['fs', 'os', 'child_process', 'path', 'obsidian', '@codemirror/*'], charset: 'utf8', logLevel: 'warning'
};
module.exports = config;
if (require.main === module) {
  const {version, id} = require('./manifest.json');
  const pkg = require('./package.json');
  if (version !== pkg.version || id !== pkg.name) throw Error('Manifest and package mismatch');
  const markedLicense = fs.readFileSync('node_modules/marked/LICENSE', 'utf8');
  buildSync({...config, entryPoints: ['src/main.ts'], outfile: 'main.js', footer: {js: '/*!\n'+markedLicense+'\n*/'}});
  fs.writeFileSync('styles.css', ['outline', 'preview', 'modal', 'reader', 'knowledge', 'reference', 'share'].map(name =>
    fs.readFileSync(name+'.css', 'utf8').trimEnd()+'\n').join('\n'));
}
