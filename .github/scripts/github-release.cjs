const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const files = ['main.js', 'manifest.json', 'styles.css'];

function bumped(previous, version) {
  const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if (!semver.test(previous) || !semver.test(version)) throw Error('Expected x.y.z versions');
  const order = version.localeCompare(previous, 'en', {numeric:true});
  if (order < 0) throw Error(`Refusing version rollback: ${previous} -> ${version}`);
  return order > 0;
}

function check() {
  const {BEFORE, GITHUB_ENV, GITHUB_SHA} = process.env;
  if (/^0{40}$/.test(BEFORE)) return; // A newly created branch has no previous version.
  const previous = JSON.parse(git('show', BEFORE + ':manifest.json')).version;
  const {version} = require('../../manifest.json');
  if (!bumped(previous, version)) return console.log('Version unchanged. Skipping release.');
  if (git('tag', '--list', version) && git('rev-parse', 'refs/tags/' + version + '^{commit}') !== GITHUB_SHA)
    throw Error(`Tag ${version} already points to a different commit`);
  fs.appendFileSync(GITHUB_ENV, 'RELEASE_VERSION=' + version + '\n');
}

function notesFor(changelog, version) {
  const sections = changelog.split(/^## /m).slice(1);
  const section = sections.find(s => s.split('\n', 1)[0].trim() === version);
  return section?.split('\n').slice(1).join('\n').trim();
}

function publish() {
  const {RELEASE_VERSION: version, GITHUB_SHA, RUNNER_TEMP} = process.env;
  if (git('rev-parse', 'HEAD') !== GITHUB_SHA || version !== require('../../manifest.json').version)
    throw Error('Release does not match the tested checkout');
  const gh = (...args) => execFileSync('gh', args, {stdio:'inherit'});
  const existing = execFileSync('gh', ['api', '--paginate', 'repos/{owner}/{repo}/releases?per_page=100',
    '--jq', `.[] | select(.tag_name == "${version}") | .draft`], {encoding:'utf8'}).trim();
  if (existing === 'true') throw Error('Review the existing release draft before retrying');
  if (existing === 'false') return console.log(`Release ${version} already published.`);

  const dir = fs.mkdtempSync(path.join(RUNNER_TEMP, 'release-'));
  fs.mkdirSync(path.join(dir, 'code-outline'));
  for (const file of files) fs.copyFileSync(file, path.join(dir, 'code-outline', file));
  const zip = path.join(dir, `Code-Outline-${version}.zip`);
  execFileSync('zip', ['-q', zip, ...files.map(f => 'code-outline/' + f)], {cwd:dir});
  const notes = notesFor(fs.readFileSync('CHANGELOG.md', 'utf8'), version);
  gh('release', 'create', version, '--target', GITHUB_SHA, '--title', 'Code Outline ' + version,
    ...(notes ? ['--notes', notes] : ['--generate-notes']), ...files, zip);
}

if (require.main === module) {
  if (process.argv[2] === 'check') check();
  else if (process.argv[2] === 'publish') publish();
  else throw Error('Expected check or publish');
}
module.exports = {bumped, notesFor};
