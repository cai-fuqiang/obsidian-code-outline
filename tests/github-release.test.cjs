const test = require('node:test');
const assert = require('node:assert/strict');
const {bumped, notesFor} = require('../.github/scripts/github-release.cjs');

test('release only on a numeric version increase', () => {
  assert.equal(bumped('1.2.5', '1.2.6'), true);
  assert.equal(bumped('1.9.12', '1.10.0'), true);
  assert.equal(bumped('1.2.6', '1.2.6'), false);
  assert.throws(() => bumped('1.2.6', '1.2.5'), /rollback/);
  for (const value of ['1.2', 'v1.2.6', '1.2.06', '1.2.6-rc1'])
    assert.throws(() => bumped('1.2.5', value), /x.y.z/);
});

test('release notes include only the matching changelog section', () => {
  const log = '# Versions\n\n## 1.2.60\n\nnewer\n\n## 1.2.6\n\n- one\n- two\n\n## 1.2.5\n\nolder';
  assert.equal(notesFor(log, '1.2.6'), '- one\n- two');
  assert.equal(notesFor(log, '1.2.7'), undefined);
});
