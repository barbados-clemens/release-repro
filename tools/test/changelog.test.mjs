import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderChangelog } from './helpers.mjs';

// Mirror the conventional commits config from nx.json so the renderer knows
// type → title mappings.
const conventionalCommitsConfig = {
  types: {
    fix: { semverBump: 'patch', changelog: { title: 'Bug Fixes' } },
    feat: { semverBump: 'minor', changelog: { title: 'New Features' } },
    docs: { semverBump: 'none', changelog: { title: 'Documentation Changes' } },
    chore: { changelog: false },
    ci: { changelog: false },
  },
};

describe('Changelog: breaking change section', () => {
  it('should render a BREAKING CHANGE section for breaking changes', async () => {
    const output = await renderChangelog({
      changes: [
        {
          type: 'feat',
          scope: 'two',
          description: 'redesign API',
          isBreaking: true,
          affectedProjects: '*',
        },
      ],
      version: '2.0.0',
      project: '@release-repro/two',
      conventionalCommitsConfig,
    });

    assert.match(output, /breaking change/i, 'should contain breaking change section');
  });
});

describe('Changelog: type grouping', () => {
  it('should group changes under correct type headings', async () => {
    const output = await renderChangelog({
      changes: [
        {
          type: 'fix',
          scope: 'one',
          description: 'fix a bug',
          affectedProjects: '*',
        },
        {
          type: 'feat',
          scope: 'one',
          description: 'add a feature',
          affectedProjects: '*',
        },
        {
          type: 'docs',
          scope: 'one',
          description: 'update docs',
          affectedProjects: '*',
        },
      ],
      version: '1.1.0',
      project: '@release-repro/one',
      conventionalCommitsConfig,
    });

    assert.match(output, /### Bug Fixes/, 'should have Bug Fixes heading');
    assert.match(output, /### New Features/, 'should have New Features heading');
    assert.match(output, /### Documentation Changes/, 'should have Documentation Changes heading');
  });
});

describe('Changelog: version header format', () => {
  it('should render the version as a heading', async () => {
    const output = await renderChangelog({
      changes: [
        {
          type: 'fix',
          scope: 'one',
          description: 'something',
          affectedProjects: '*',
        },
      ],
      version: '3.6.0',
      project: '@release-repro/one',
      conventionalCommitsConfig,
    });

    assert.match(output, /##? 3\.6\.0/, 'should contain version heading');
  });
});

describe('Changelog: no changes fallback', () => {
  it('should render fallback text when there are no changes', async () => {
    const output = await renderChangelog({
      changes: [],
      version: '1.0.1',
      project: '@release-repro/one',
      conventionalCommitsConfig,
    });

    // The renderer is configured with entryWhenNoChanges text in helpers.mjs
    assert.match(
      output,
      /version bump only|no code changes/i,
      'should contain fallback text',
    );
  });
});
