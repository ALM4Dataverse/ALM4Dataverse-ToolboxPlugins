# Releasing

The tool is published in two places, in this order:

1. `Alm4Dataverse.SetupWorker` on nuget.org.
2. The `@alm4dataverse/setup` tool package on npm. Power Platform ToolBox syncs accepted tools from
   npm into the marketplace.

The `Release` GitHub Actions workflow performs both steps from a `v<version>` tag. It publishes the
worker first and waits until the exact package version is available on nuget.org before publishing
the tool.

## One-time setup

1. Make the repository public. The package metadata and marketplace README use public
   `github.com` and `raw.githubusercontent.com` URLs, and the release workflow asks npm for trusted
   provenance.
2. Create or join the `@alm4dataverse` npm organization and confirm the account can publish
   `@alm4dataverse/setup`.
3. Create a nuget.org account with permission to publish `Alm4Dataverse.SetupWorker`.
4. Add repository Actions secrets:
   - `NPM_TOKEN` — an npm automation token with publish access to `@alm4dataverse`.
   - `NUGET_API_KEY` — a nuget.org API key scoped to push new versions of
     `Alm4Dataverse.SetupWorker`.
5. Create a `release` environment in **Settings > Environments**. Add required reviewers if the
   release needs manual approval.
6. Submit the tool at <https://www.powerplatformtoolbox.com/submit-tool> after the first npm
   publication. The marketplace submission is separate from the GitHub release workflow.

Never commit either token. The workflow reads them only from Actions secrets.

## Pick a version

Use stable semantic versions. Marketplace verification requires `1.0.0` or later. Prerelease versions
are rejected because the marketplace reads npm's `latest` tag.

```bash
npm run release:prepare -- 1.1.0
npm install
npm run release:check
```

`release:prepare` updates the tool package, `pptb.config.json`, the worker project and the root
lockfile together. Review the change and commit it:

```bash
git add package.json package-lock.json pptb/setup
git commit -m "chore: release 1.1.0"
```

## Publish

Create and push the matching tag. The tag must be `v` followed by the exact package version.

```bash
git tag v1.1.0
git push origin v1.1.0
```

The `Release` workflow:

1. Checks that the tag, npm package, NuGet package and `pptb.config.json` versions match.
2. Runs the tool tests, worker build, PPTB validator, package verification and npm audit.
3. Publishes `Alm4Dataverse.SetupWorker` to nuget.org.
4. Waits for that NuGet version to resolve.
5. Builds the standalone npm package and publishes it with provenance.
6. Creates or updates the GitHub release with the npm and NuGet artifacts.

To retry a partially completed release without moving the tag, run the **Release** workflow
manually and enter the existing tag. NuGet publishing uses `--skip-duplicate`. The npm step compares
the packed tarball with the published SHA-1: it skips an identical publication and fails if the
version already exists with different contents. GitHub release artifacts are uploaded with
`--clobber`, so the artifact step can be retried independently.

## Verify before announcing

1. Install the published version in Power Platform ToolBox Desktop through **Debug > Install from
   npm**.
2. Launch setup for a local folder and a remote repository.
3. Confirm the README and icon render in the marketplace preview.
4. Check `npm audit --audit-level=high` and the release run are green.

## Marketplace submission

Publish and test the npm package first. Then submit the package name and up to three categories at
<https://www.powerplatformtoolbox.com/submit-tool>. After acceptance, use **My Tools > Get
Verified** to request the separate human review. Do not publish an update while verification is
queued; an update cancels the request.
