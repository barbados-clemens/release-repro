import { ReleaseClient } from 'nx/release/index.js';

/**
 * Run NX release programmatically.
 *
 * @param {object} options
 * @param {boolean} [options.dryRun=true]
 * @param {boolean} [options.verbose=false]
 * @param {string} [options.preid] - Prerelease identifier (e.g. 'rc', 'beta')
 * @param {import('nx/release').NxReleaseConfiguration} [options.configOverrides={}]
 * @returns {Promise<{ versionResult: import('nx/release').NxReleaseVersionResult, changelogResult: import('nx/release').NxReleaseChangelogResult }>}
 */
export async function runRelease({
  dryRun = true,
  verbose = false,
  preid,
  configOverrides = {},
} = {}) {
  const client = new ReleaseClient(configOverrides);

  const sharedArgs = {
    dryRun,
    verbose,
    gitCommit: false,
    gitTag: false,
    stageChanges: false,
  };

  const versionResult = await client.releaseVersion({
    ...sharedArgs,
    ...(preid ? { preid } : {}),
  });

  const changelogResult = await client.releaseChangelog({
    ...sharedArgs,
    versionData: versionResult.projectsVersionData,
    createRelease: false,
  });

  return { versionResult, changelogResult };
}

// CLI entry point
const isMain =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('/tools/release.mjs');

if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  const verbose = process.argv.includes('--verbose');

  runRelease({ dryRun, verbose })
    .then(({ versionResult, changelogResult }) => {
      console.log('\n--- Version Result ---');
      console.log(JSON.stringify(versionResult, null, 2));
      console.log('\n--- Changelog Result ---');
      console.log(
        JSON.stringify(
          changelogResult,
          (key, value) =>
            typeof value === 'function' ? '[Function]' : value,
          2,
        ),
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
