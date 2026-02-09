import { execSync, execFileSync } from 'node:child_process';
import { runRelease } from '../release.mjs';

const ROOT = new URL('../../', import.meta.url).pathname.replace(/\/$/, '');
const PROJECTS = ['one', 'two', 'three'];

function git(cmd) {
  return execSync(`git ${cmd}`, { cwd: ROOT, encoding: 'utf-8' }).trim();
}

// ---------------------------------------------------------------------------
// Git state management (for version tests)
// ---------------------------------------------------------------------------

/** Safety check — refuses to run on a dirty working tree. */
export function assertCleanWorkingTree() {
  const status = git('status --porcelain');
  if (status) {
    throw new Error(
      `Working tree is dirty — refusing to manipulate git state.\n${status}`,
    );
  }
}

/** Snapshot current HEAD and all tags. */
export function captureGitState() {
  const headSha = git('rev-parse HEAD');
  const tagLines = git("tag -l --format='%(refname:short)%09%(objectname)'");
  const tags = tagLines
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, sha] = line.split('\t');
      return { name, sha };
    });
  return { headSha, tags };
}

/** Hard-reset to saved HEAD, delete all current tags, recreate saved tags. */
export function restoreGitState(snapshot) {
  git(`reset --hard ${snapshot.headSha}`);

  // Delete all current tags
  const currentTags = git('tag -l').split('\n').filter(Boolean);
  for (const tag of currentTags) {
    git(`tag -d ${tag}`);
  }

  // Recreate saved tags
  for (const { name, sha } of snapshot.tags) {
    git(`tag ${name} ${sha}`);
  }
}

/** Delete all existing git tags. */
function deleteAllTags() {
  const currentTags = git('tag -l').split('\n').filter(Boolean);
  for (const tag of currentTags) {
    git(`tag -d ${tag}`);
  }
}

/** Create a tag (shell-safe). */
function createTag(project, version) {
  const tagName = `v${version}-@release-repro/${project}`;
  execFileSync('git', ['tag', tagName], { cwd: ROOT, encoding: 'utf-8' });
}

/** Create a commit touching libs/{project}/.test-sentinel (shell-safe). */
function createCommit(message, project) {
  const sentinelPath = `libs/${project}/.test-sentinel`;
  execSync(`echo "${Date.now()}" > "${ROOT}/${sentinelPath}"`, { cwd: ROOT });
  git(`add ${sentinelPath}`);
  execFileSync('git', ['commit', '-m', message], {
    cwd: ROOT,
    encoding: 'utf-8',
  });
}

/**
 * Set up a scenario by creating tags and commits.
 *
 * @param {object} scenario
 * @param {Record<string, string>} scenario.tags - Map of project short name → version (e.g. { one: '1.0.0' })
 * @param {{ message: string, project: string }[]} scenario.commits - Commits to create
 * @param {Record<string, string>} [scenario.prereleaseTags] - Optional second set of tags created after a bridge commit
 */
export function setupScenario({ tags, commits, prereleaseTags }) {
  deleteAllTags();

  for (const [project, version] of Object.entries(tags)) {
    createTag(project, version);
  }

  // If prerelease tags are specified, create a bridge commit then tag
  if (prereleaseTags) {
    createCommit('chore: bridge commit for prerelease', PROJECTS[0]);
    for (const [project, version] of Object.entries(prereleaseTags)) {
      createTag(project, version);
    }
  }

  for (const { message, project } of commits) {
    createCommit(message, project);
  }
}

/**
 * Set up a scenario and run release in dry-run mode.
 *
 * @param {object} scenario - Same shape as setupScenario param
 * @param {object} [releaseOptions] - Extra options for runRelease
 * @param {import('nx/release').NxReleaseConfiguration} [releaseOptions.configOverrides] - Config overrides
 * @param {string} [releaseOptions.preid] - Prerelease identifier (e.g. 'rc')
 * @returns {Promise<{ versionResult, changelogResult }>}
 */
export async function runScenario(scenario, { configOverrides = {}, preid } = {}) {
  setupScenario(scenario);
  return runRelease({
    dryRun: true,
    verbose: false,
    preid,
    configOverrides: {
      version: { preVersionCommand: '' },
      ...configOverrides,
    },
  });
}

/**
 * Extract a project's version data from the release result.
 *
 * @param {object} versionResult
 * @param {string} shortName - e.g. 'one'
 * @returns {{ currentVersion: string, newVersion: string | null }}
 */
export function getProjectVersion(versionResult, shortName) {
  return versionResult.projectsVersionData[`@release-repro/${shortName}`];
}

// ---------------------------------------------------------------------------
// Changelog renderer factory (for changelog tests)
// ---------------------------------------------------------------------------

/**
 * Render a changelog using DefaultChangelogRenderer directly — no git needed.
 *
 * @param {object} opts
 * @param {import('nx/release/changelog-renderer/index.js').ChangelogChange[]} opts.changes
 * @param {string} opts.version
 * @param {string|null} [opts.project=null]
 * @param {object} [opts.renderOptions={}]
 * @param {object} [opts.conventionalCommitsConfig={}]
 * @returns {Promise<string>}
 */
export async function renderChangelog({
  changes,
  version,
  project = null,
  renderOptions = {},
  conventionalCommitsConfig = {},
}) {
  const rendererModule = await import('nx/release/changelog-renderer/index.js');
  // CJS→ESM interop: the class is at module.default.default
  const DefaultChangelogRenderer =
    rendererModule.default?.default ?? rendererModule.default;

  const renderer = new DefaultChangelogRenderer({
    changes,
    changelogEntryVersion: version,
    project,
    entryWhenNoChanges: 'This was a version bump only, there were no code changes.',
    isVersionPlans: false,
    changelogRenderOptions: {
      authors: false,
      mapAuthorsToGitHubUsernames: false,
      commitReferences: false,
      versionTitleDate: false,
      ...renderOptions,
    },
    conventionalCommitsConfig,
    remoteReleaseClient: {
      remoteReleaseProviderName: 'stub',
      getRemoteRepoData: () => null,
      formatReferences: () => '',
      applyUsernameToAuthors: async () => {},
    },
  });

  return renderer.render();
}
