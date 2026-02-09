import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { runRelease } from './release.mjs';

// Shared config: skip the build preVersionCommand in tests
const noPreVersion = { version: { preVersionCommand: '' } };

describe('default config', () => {
  let versionResult;
  let changelogResult;

  before(async () => {
    ({ versionResult, changelogResult } = await runRelease({
      dryRun: true,
      verbose: false,
      configOverrides: noPreVersion,
    }));
  });

  it('should resolve versions for all 3 projects', () => {
    const projects = Object.keys(versionResult.projectsVersionData);
    assert.deepStrictEqual(projects.sort(), [
      '@release-repro/one',
      '@release-repro/three',
      '@release-repro/two',
    ]);
  });

  it('should have undefined workspaceVersion (independent versioning)', () => {
    assert.strictEqual(versionResult.workspaceVersion, undefined);
  });

  // NX defaults merge ci type as semverBump: 'patch' even when nx.json sets
  // changelog: false — the changelog flag only controls changelog output, not
  // whether a version bump occurs.
  it('should bump @release-repro/one to 1.1.1 (ci defaults to patch bump)', () => {
    const one = versionResult.projectsVersionData['@release-repro/one'];
    assert.strictEqual(one.currentVersion, '1.1.0');
    assert.strictEqual(one.newVersion, '1.1.1');
  });

  // NX treats prerelease versions specially: when current version is a
  // prerelease, it resolves the specifier as "prerelease" (incrementing the
  // prerelease counter) rather than graduating to the major/minor/patch version.
  it('should bump @release-repro/two prerelease (1.1.1-rc.0 → 1.1.1-rc.1)', () => {
    const two = versionResult.projectsVersionData['@release-repro/two'];
    assert.strictEqual(two.currentVersion, '1.1.1-rc.0');
    assert.strictEqual(two.newVersion, '1.1.1-rc.1');
  });

  it('should bump @release-repro/three prerelease (1.2.0-rc.0 → 1.2.0-rc.1)', () => {
    const three = versionResult.projectsVersionData['@release-repro/three'];
    assert.strictEqual(three.currentVersion, '1.2.0-rc.0');
    assert.strictEqual(three.newVersion, '1.2.0-rc.1');
  });

  it('should generate changelogs for all bumped projects', () => {
    const changelogProjects = Object.keys(
      changelogResult.projectChangelogs ?? {},
    );
    assert.ok(
      changelogProjects.includes('@release-repro/one'),
      'one should have a changelog',
    );
    assert.ok(
      changelogProjects.includes('@release-repro/two'),
      'two should have a changelog',
    );
    assert.ok(
      changelogProjects.includes('@release-repro/three'),
      'three should have a changelog',
    );
  });

  it('should mention breaking change in two changelog', () => {
    const twoChangelog =
      changelogResult.projectChangelogs?.['@release-repro/two'];
    assert.ok(twoChangelog, 'two changelog should exist');
    assert.match(
      twoChangelog.contents,
      /breaking change/i,
      'should mention "breaking change"',
    );
  });

  it('should have correct rawVersion on changelog entries', () => {
    const two = changelogResult.projectChangelogs?.['@release-repro/two'];
    const three = changelogResult.projectChangelogs?.['@release-repro/three'];
    assert.strictEqual(two?.releaseVersion.rawVersion, '1.1.1-rc.1');
    assert.strictEqual(three?.releaseVersion.rawVersion, '1.2.0-rc.1');
  });
});

describe('config overrides', () => {
  it('should filter to only @release-repro/two when projects override is set', async () => {
    const { versionResult } = await runRelease({
      dryRun: true,
      configOverrides: {
        ...noPreVersion,
        projects: ['@release-repro/two'],
      },
    });

    const projects = Object.keys(versionResult.projectsVersionData);
    assert.deepStrictEqual(projects, ['@release-repro/two']);
  });

  it('should bump @release-repro/one when ci type gets semverBump: patch', async () => {
    const { versionResult } = await runRelease({
      dryRun: true,
      configOverrides: {
        ...noPreVersion,
        conventionalCommits: {
          types: {
            ci: { semverBump: 'patch', changelog: true },
          },
        },
      },
    });

    const one = versionResult.projectsVersionData['@release-repro/one'];
    assert.ok(one.newVersion !== null, 'one should be bumped');
    assert.strictEqual(one.newVersion, '1.1.1');
  });
});
