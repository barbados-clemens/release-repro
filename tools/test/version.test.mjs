import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCleanWorkingTree,
  captureGitState,
  restoreGitState,
  runScenario,
  getProjectVersion,
} from './helpers.mjs';

process.env.NX_DAEMON = 'false';

// NX matches commit scope against the full project name (@release-repro/one).
// When useCommitScope is true (default), a commit whose scope doesn't match the
// project name is treated as an indirect change and always resolves as "patch".
const SCOPE = {
  one: '@release-repro/one',
  two: '@release-repro/two',
  three: '@release-repro/three',
};

let snapshot;

before(() => {
  assertCleanWorkingTree();
  snapshot = captureGitState();
});

describe('creating stable patch/minor/major', () => {
  after(() => restoreGitState(snapshot));

  it('should resolve fix→patch, feat→minor, feat!→major', async () => {
    const { versionResult } = await runScenario({
      tags: { one: '1.0.0', two: '1.0.0', three: '1.0.0' },
      commits: [
        { message: `fix(${SCOPE.one}): patch fix`, project: 'one' },
        { message: `feat(${SCOPE.two}): new feature`, project: 'two' },
        {
          message: `feat(${SCOPE.three})!: breaking feature`,
          project: 'three',
        },
      ],
    });

    const one = getProjectVersion(versionResult, 'one');
    const two = getProjectVersion(versionResult, 'two');
    const three = getProjectVersion(versionResult, 'three');

    assert.strictEqual(one.newVersion, '1.0.1', 'fix → patch');
    assert.strictEqual(two.newVersion, '1.1.0', 'feat → minor');
    assert.strictEqual(three.newVersion, '2.0.0', 'feat! → major');
  });
});

describe('prerelease bump', () => {
  after(() => restoreGitState(snapshot));

  it('should increment prerelease counter regardless of commit severity', async () => {
    // NX with strictPreid (default) needs both a stable base and a prerelease tag.
    // Stable tags at HEAD, then a bridge commit, then prerelease tags, then test commits.
    const { versionResult } = await runScenario(
      {
        tags: { one: '1.0.0', two: '1.0.0', three: '1.0.0' },
        prereleaseTags: {
          one: '2.0.0-rc.0',
          two: '2.0.0-rc.0',
          three: '2.0.0-rc.0',
        },
        commits: [
          { message: `fix(${SCOPE.one}): patch fix`, project: 'one' },
          { message: `feat(${SCOPE.two}): new feature`, project: 'two' },
          {
            message: `feat(${SCOPE.three})!: breaking feature`,
            project: 'three',
          },
        ],
      },
      { preid: 'rc' }
    );

    const one = getProjectVersion(versionResult, 'one');
    const two = getProjectVersion(versionResult, 'two');
    const three = getProjectVersion(versionResult, 'three');

    // Prerelease versions always resolve as "prerelease" (bumps rc counter)
    // regardless of commit severity — even breaking changes just bump rc
    assert.ok(one.newVersion !== null, 'one should be bumped');
    assert.ok(two.newVersion !== null, 'two should be bumped');
    assert.ok(three.newVersion !== null, 'three should be bumped');

    assert.match(one.newVersion, /rc/, 'one should remain prerelease');
    assert.match(two.newVersion, /rc/, 'two should remain prerelease');
    assert.match(three.newVersion, /rc/, 'three should remain prerelease');
  });
});

describe('docs only changes', () => {
  after(() => restoreGitState(snapshot));

  it('should not bump any project when only docs commits exist', async () => {
    const { versionResult } = await runScenario({
      tags: { one: '1.0.0', two: '1.0.0', three: '1.0.0' },
      commits: [
        { message: `docs(${SCOPE.one}): update readme`, project: 'one' },
      ],
    });

    const one = getProjectVersion(versionResult, 'one');
    const two = getProjectVersion(versionResult, 'two');
    const three = getProjectVersion(versionResult, 'three');

    assert.strictEqual(one.newVersion, null, 'docs → no bump');
    assert.strictEqual(two.newVersion, null, 'no commits → no bump');
    assert.strictEqual(three.newVersion, null, 'no commits → no bump');
  });
});

describe('Config override changes behavior', () => {
  after(() => restoreGitState(snapshot));

  it('should bump when docs type is overridden to patch', async () => {
    const { versionResult } = await runScenario(
      {
        tags: { one: '1.0.0', two: '1.0.0', three: '1.0.0' },
        commits: [
          { message: `docs(${SCOPE.one}): update readme`, project: 'one' },
        ],
      },
      {
        configOverrides: {
          conventionalCommits: {
            types: {
              docs: { semverBump: 'patch' },
            },
          },
        },
      }
    );

    const one = getProjectVersion(versionResult, 'one');
    assert.strictEqual(one.newVersion, '1.0.1', 'docs overridden to patch');
  });
});
