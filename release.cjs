// Publish to the local installation branch without switching the source checkout.
const {execFileSync} = require('node:child_process');
const {version} = require('./manifest.json');
const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const feedGit = (input, ...args) =>
  execFileSync('git', args, {input, encoding: 'utf8'}).trim();
const check = (ok, reason) => {
  if (!ok) throw new Error(reason);
};

check(git('branch', '--show-current') === 'main' && !git('status', '--porcelain'),
  '请先在 main 分支提交所有改动。');
const source = git('rev-parse', 'HEAD');
const previous = git('rev-parse', '--verify', 'refs/heads/plugin');
check(!git('worktree', 'list', '--porcelain').split('\n').includes('branch refs/heads/plugin'),
  'plugin 正在其他工作树中使用，请先切换该工作树的分支。');
const oldVersion = JSON.parse(git('show', previous + ':manifest.json')).version;
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
check(semver.test(version) && semver.test(oldVersion) &&
  version.localeCompare(oldVersion, 'en', {numeric: true}) > 0,
  `请将 manifest.json 和 package.json 的版本更新到高于 ${oldVersion} 的 x.y.z 版本。`);
check(!git('tag', '--list', version, 'plugin/' + version), '版本标签已存在。');

execFileSync(process.execPath, [process.env.npm_execpath, 'test'], {stdio: 'inherit'});
execFileSync('python3', ['-B', 'tests/permalink_test.py'], {stdio: 'inherit'});
check(!git('status', '--porcelain'), '测试期间工作区有改动，已停止发布。');

const files = ['main.js', 'manifest.json', 'styles.css'];
const tree = feedGit(files.map(file =>
  `100644 blob ${git('hash-object', '-w', '--no-filters', file)}\t${file}\n`
).join(''), 'mktree');
const build = git('commit-tree', tree, '-p', previous, '-m', `Code Outline ${version}`,
  '-m', `Source: ${source}`);

// Advance the branch and create both tags together, or leave all three unchanged.
feedGit(`verify refs/heads/main ${source}
update refs/heads/plugin ${build} ${previous}
create refs/tags/${version} ${source}
create refs/tags/plugin/${version} ${build}
`, 'update-ref', '--stdin');
console.log(`本地 plugin 分支已更新至 ${version}。在安装目录运行 git pull --ff-only 即可更新。`);
