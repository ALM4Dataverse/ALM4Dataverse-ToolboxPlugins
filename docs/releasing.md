# Releasing

The versioned release is published in three places, in this order:

1. `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` on nuget.org.
2. The `@alm4dataverse/powerplatformtoolbox-setup` tool package on npm. Power Platform ToolBox
   syncs accepted tools from npm into the marketplace.
3. `Alm4Dataverse.XrmToolBox` on nuget.org for the XrmToolBox companion.

The `Release` GitHub Actions workflow performs all three steps from a `v<version>` tag. It publishes
the worker first and waits until the exact package version is available on nuget.org, then publishes
the npm tool and the XrmToolBox plugin, and attaches all artifacts to the GitHub release. The
XrmToolBox plugin job runs on Windows because it targets .NET Framework 4.8.

## One-time setup

1. Make the repository public. The package metadata, marketplace README and provenance checks use
   public `github.com` and `raw.githubusercontent.com` URLs.
2. Create or join the `@alm4dataverse` npm organization and confirm the account can publish
   `@alm4dataverse/powerplatformtoolbox-setup`.
3. Configure NuGet trusted publishing on nuget.org. Create policies with:
   - **Repository Owner:** `ALM4Dataverse`
   - **Repository:** `ALM4Dataverse-ToolboxPlugins`
   - **Workflow File:** `release.yml`
   - **Environment:** `release`
   - **Package scope:** `Alm4Dataverse.PowerPlatformToolBox.SetupWorker`

   Create a second policy with the same repository/workflow/environment and **Package scope**
   `Alm4Dataverse.XrmToolBox`. The Windows `publish-xrmtoolbox` job uses this policy to publish the
   plugin.
4. Add a repository Actions variable named `NUGET_USER` containing your nuget.org profile name
   (not an email address). The workflow exchanges the GitHub OIDC token for a temporary NuGet API key
   using that policy.
5. Create a `release` environment in **Settings > Environments**. Add required reviewers if the
   release needs manual approval.
6. Publish npm `1.0.0` manually once, then add its trusted publisher. npm does not allow a trusted
   publisher to create the package before its first publication.
7. Submit the tool at <https://www.powerplatformtoolbox.com/submit-tool> after the first npm
   publication. The marketplace submission is separate from the GitHub release workflow.

NuGet publishing does not use a stored API key: `.github/workflows/release.yml` obtains a short-lived
key from `NuGet/login@v1` immediately before pushing the worker. npm publishing also uses OIDC, with
no `NPM_TOKEN`; npm automatically attaches provenance for public repositories.

## First npm publication

Run these commands from the merged `main` branch while logged in to an npm account that owns the
`@alm4dataverse` organization:

```bash
npm login
npm ci
npm run check
npm run validate
npm run finalize-package --workspace @alm4dataverse/powerplatformtoolbox-setup
mkdir -p artifacts/npm
npm pack --workspace @alm4dataverse/powerplatformtoolbox-setup --pack-destination artifacts/npm
npm publish artifacts/npm/alm4dataverse-powerplatformtoolbox-setup-1.0.0.tgz --access public --tag latest
npm view @alm4dataverse/powerplatformtoolbox-setup@1.0.0
```

The manual publish has no provenance because it does not run in GitHub Actions. It exists only to
create the package and validate its contents.

Then open **npmjs.com > Packages > @alm4dataverse/powerplatformtoolbox-setup > Settings > Trusted
publishing** and add a GitHub Actions publisher:

- **Organization or user:** `ALM4Dataverse`
- **Repository:** `ALM4Dataverse-ToolboxPlugins`
- **Workflow filename:** `release.yml`
- **Environment name:** `release`
- **Allowed actions:** `npm publish` (enable `npm dist-tag` only if releases need to move tags)

The manual publication does not validate the trusted connection. A release that finds the same
version already on npm skips publishing, which also does not validate it. Add the npm trusted
publisher when you are ready to publish the next version, and finish that first trusted publication
within two days or npm expires the connection.

The release workflow upgrades npm to 11.5.1 or later before publishing, as required by npm trusted
publishing.

## Package contents

The npm tarball contains:

- `dist/index.html`, a single IIFE JavaScript bundle, CSS, the vector SVG icon and source maps;
- `package.json` and `pptb.config.json`;
- `pinned-release.json`, the exact ALM4Dataverse tag and provider SHA-256 values embedded in the
  worker;
- `README.md`, `CHANGELOG.md` and `LICENSE`;
- `npm-shrinkwrap.json` for the runtime tool dependencies.

The XrmToolBox NuGet package `Alm4Dataverse.XrmToolBox` contains:

- `lib/net48/Plugins/Alm4Dataverse.XrmToolBox.dll` - the plugin assembly;
- `lib/net48/Plugins/Alm4Dataverse.XrmToolBox/Alm4Dataverse.Toolbox.Core.dll` - the shared core;
- `lib/net48/Plugins/Alm4Dataverse.XrmToolBox/ui/**` - the shared React UI;
- the package README and a dependency on `XrmToolBoxPackage` with the tested minimum version.

The plugin version is read from `pptb/setup/package.json` by `xrmtoolbox/setup/build.ps1`, so the
worker, PPTB tool and XrmToolBox plugin always share the same repository version.

## Pick a version

The tool version matches the ALM4Dataverse release it pins. We publish stable semantic versions;
marketplace verification requires `1.0.0` or later and rejects prereleases because the marketplace
reads npm's `latest` tag.

The `Sync ALM4Dataverse release` workflow handles the normal path. It looks for the newest stable
ALM4Dataverse release, updates `pinned-release.json` with the tag and both provider SHA-256 values,
runs `release:prepare` with the matching version, commits the change, creates the `v<version>` tag
and starts the release workflow. A maintainer can run the same update locally:

```bash
npm run pin:release
npm install
npm run release:check
```

To pin a specific upstream release instead of the newest stable one:

```bash
npm run pin:release -- --tag v1.34.3
```

`pin:release` updates `pinned-release.json`, `package.json`, `pptb.config.json`, the worker project,
the root lockfile and both changelogs together. Review the change and commit it when running the
workflow manually:

```bash
git add package.json package-lock.json pptb/setup xrmtoolbox/setup/CHANGELOG.md
git commit -m "chore: release 1.34.3"
```

## Publish

For a manual release, create and push the matching tag. The tag must be `v` followed by the exact
package version. The automated sync normally does this for you.

```bash
git tag v1.34.3
git push origin v1.34.3
```

The `Release` workflow:

1. Checks that the tag, npm package, NuGet package, `pptb.config.json` versions and pinned
   ALM4Dataverse release match.
2. Runs the tool tests, worker build, PPTB validator, package verification and npm audit.
3. Publishes `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` to nuget.org.
4. Waits for that NuGet version to resolve.
5. Builds the standalone npm package and publishes it with OIDC trusted publishing.
6. Builds and publishes `Alm4Dataverse.XrmToolBox` to nuget.org from the Windows job.
7. Creates or updates the GitHub release with the npm, worker and XrmToolBox artifacts, and
   prepends a link to the versioned documentation for the release tag.

## Automated ALM4Dataverse pin and release

`.github/workflows/sync-alm4dataverse-release.yml` keeps the tool in step with upstream:

1. Runs on a schedule (**Actions > Sync ALM4Dataverse release > Run workflow** also works, with an
   optional `tag` input).
2. Finds the newest stable ALM4Dataverse release and computes the SHA-256 of both provider setup
   scripts.
3. Updates `pinned-release.json`, sets the matching tool version and changelog entry, and runs the
   normal checks.
4. Skips the run when that tool version is already tagged.
5. Opens and merges a pull request to `main` when files changed, creates the matching `v<version>`
   tag and starts the `Release` workflow with `workflow_dispatch`.

The workflow needs `contents: write` and `actions: write`, and the repository must allow GitHub
Actions to create pull requests so the sync can merge its update through the protected `main`
branch. Pushing a tag with the default `GITHUB_TOKEN` does not trigger another workflow, so the
sync explicitly dispatches `release.yml`.

To retry a partially completed release without moving the tag, run the **Release** workflow
manually and enter the existing tag. NuGet publishing uses `--skip-duplicate`. The npm step compares
the packed tarball with the published SHA-1: it skips an identical publication and fails if the
version already exists with different contents. GitHub release artifacts are uploaded with
`--clobber`, so the artifact step can be retried independently.

## Verify before announcing

1. Install the published version in Power Platform ToolBox Desktop through **Debug > Install from
   npm**.
2. Launch setup for a local folder and a remote repository.
3. Install `Alm4Dataverse.XrmToolBox` from the XrmToolBox Tool Library or NuGet, launch it without a
   Dataverse connection, list repositories, start and display setup, and confirm a saved target
   survives a restart.
4. Run the full live XrmToolBox harness with `pwsh -File scripts/test-xrmtoolbox-e2e.ps1` and the
   mock harness with `-Mode mock`; both must pass.
5. Confirm the READMEs and icons render in the marketplace and Tool Library previews.
6. Check `npm audit --audit-level=high` and the release run are green.

## Screenshot maintenance

Screenshots are required product documentation, not optional release artwork. **After every change
to the tool, inspect and refresh the screenshots in the same change** so they continue to show the
current UI and behavior, even when the change appears non-visual. Do not merge or release a tool
change with stale screenshots. Do not use a loading, error or incomplete wizard screen as the
embedded-wizard screenshot.

Keep these files current and referenced from the READMEs:

- `docs/images/worker-permission.png` — the permission notice shown before the native worker starts.
- `docs/images/setup-launcher.png` — the launcher showing the pinned ALM4Dataverse version and both
  **Start setup** and **Open dashboard** actions, with no account or repository data.
- `docs/images/setup-wizard-in-ppbt.png` — the embedded setup wizard after it has loaded.
- `docs/images/saved-target-actions.png` — a saved project showing both **Setup** and **Dashboard**.
- `docs/images/project-dashboard-preview.png` — the upstream ALM4Dataverse demo dashboard preview.
- `docs/images/setup-preview-github.png` and `docs/images/setup-preview-azure-devops.png` — complete
  reviewed action plans for both providers.
- `docs/images/setup-apply-github.png` and `docs/images/setup-apply-azure-devops.png` — Apply
  confirmations that repeat the plans and show the recovery warnings.
- `docs/images/setup-results-github.png`, `docs/images/setup-results-azure-devops.png` and
  `docs/images/setup-results-stopped.png` — successful and stopped outcomes, including work already
  completed before Preview.
- `docs/images/setup-backup-confirmation.png` - the optional backup prompt for shared workflow
  repository history rewrites.
- `docs/images/xrmtoolbox-tools-list.png` - the tool entry in the XrmToolBox Tools tab.
- `docs/images/xrmtoolbox-launcher.png` - the XrmToolBox launcher with a demo repository selected.
- `docs/images/xrmtoolbox-wizard.png` - the real ALM4Dataverse wizard embedded in XrmToolBox.
- `docs/images/xrmtoolbox-saved-targets.png` - the XrmToolBox saved setups section.
- `docs/images/xrmtoolbox-icon.png` - the XrmToolBox NuGet package icon.

Capture the launcher images from the running Power Platform ToolBox tool or its local development
host (`npm run dev:mock --workspace @alm4dataverse/powerplatformtoolbox-setup`). Use representative
fictional targets, hide personal information and secrets, and make sure the relevant actions are
readable. Both providers' Preview and Apply screenshots must show the complete plans, including
variable groups, environment variables, secrets, Entra identities, Dataverse application users and
roles, and repository files. Refresh the upstream dashboard preview from the current ALM4Dataverse
documentation when its UI changes. After updating the images, check their README links and
descriptions in the rendered Markdown.

Capture the XrmToolBox images with
`pwsh -File scripts/test-xrmtoolbox-e2e.ps1 -KeepArtifacts`. The harness uses demo repositories in
mock mode and hides personal repository names.

## XrmToolBox Tool Library submission

Publish and test the NuGet package first. Then register `Alm4Dataverse.XrmToolBox` at
<https://www.xrmtoolbox.com/plugins/new/>. The portal parses the package id, version, icon URL,
project URL and README. Keep the `docs/images/xrmtoolbox-icon.png` URL valid on `main` and make sure
the package version matches the tool assembly version; the build script does this automatically.

The package can also be installed manually from NuGet or a private NuGet source for enterprise
deployments. XrmToolBox extracts the package's `lib/net48/Plugins` content into its `Plugins` folder.

## Marketplace submission

Publish and test the npm package first. Then submit the package name and up to three categories at
<https://www.powerplatformtoolbox.com/submit-tool>. After acceptance, use **My Tools > Get
Verified** to request the separate human review. Do not publish an update while verification is
queued; an update cancels the request.

## Review readiness

The [Marketplace Policy](https://docs.powerplatformtoolbox.com/policies/marketplace), [AI-Assisted
Development Policy](https://docs.powerplatformtoolbox.com/policies/ai-assisted-development) and
[reviewer checklist](https://docs.powerplatformtoolbox.com/tool-development/maturity-model#reviewer-checklist)
are the source of truth. Before submitting a new package version:

1. Run `npm run check`, `npm run validate`, and `npm audit --audit-level=high` from the repository
   root. `verify-package` also enforces the PPTB build shape: no ES module script, no `crossorigin`,
   and the entry bundle inside the document body. Confirm `pptb/setup/pinned-release.json` names the
   intended ALM4Dataverse release and that its SHA-256 values match the published assets.
2. Confirm the marketplace `README.md` is user-focused and includes screenshots, install and usage
   instructions, a `## What this tool changes` section, the exact CSP exception rationale, and the
   AI assistance disclosure. It must repeat the Preview gate, target/scope invalidation,
   point-of-action changes, Apply details, partial-change and rollback warnings, and backup scope.
   Put maintainer instructions in `docs/development.md` and link to them at the bottom of the
   README.
3. Confirm `package.json` has a descriptive `displayName`, a tool-oriented icon, a complete
   `contributors` list with a reachable maintainer, `configurations.repository` and
   `configurations.readmeUrl`, an approved license, and `features.minAPI` matching the APIs and
   workers actually used.
4. Test the published version in ToolBox Desktop in both light and dark themes, including a local
   folder target, a remote repository target, sign-in, and an error path.
5. Remove unnecessary CSP exceptions and confirm no critical or high npm vulnerabilities remain.
