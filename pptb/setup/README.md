# ALM4Dataverse Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) or open its project
dashboard without leaving Power Platform ToolBox.

ALM4Dataverse is a source-controlled application lifecycle framework for Microsoft Dataverse,
GitHub Actions and Azure DevOps. Its setup script normally opens a local browser wizard. This tool
hosts that script in a small .NET worker with the bundled PowerShell SDK, embeds the real wizard in a
ToolBox tab, then keeps the result and the first-export checklist in one place.

> **Host:** Power Platform ToolBox Desktop. The VS Code extension cannot start the native setup
> worker or embed the loopback wizard.

![Power Platform ToolBox launcher with new repository selected and dashboard disabled until a target exists](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-launcher.png)

![Saved project actions for setup and the dashboard](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/saved-target-actions.png)

![Upstream ALM4Dataverse project dashboard preview](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/project-dashboard-preview.png)

## Install

Install **ALM4Dataverse Setup and Dashboard** from the Power Platform ToolBox marketplace. If the marketplace
listing is not visible yet, install the published package from **Debug > Install from npm** using
`@alm4dataverse/powerplatformtoolbox-setup`.

Before connecting to the setup worker, the tool explains why permission is needed and waits
for you to continue. Continuing starts downloading the required tools to temporary ToolBox files;
ToolBox then shows its native-worker consent prompt. After consent, the tool checks your sign-in,
workspace and setup requirements before showing the main screen. These checks do not start an
ALM4Dataverse setup run. Successful consent is remembered for this plugin version; an update shows
the welcome again. No Dataverse connection is required in ToolBox.

## What it does

1. Defaults the shared-source repository and ref from a local folder's `alm-config.psd1`, or to
   the ALM4Dataverse repository on the `stable` ref for a fresh target.
2. Downloads `setup-github.ps1` or `setup-azdo.ps1` into a working folder and verifies the digest
   before running it.
3. Hosts the setup script in-process with the bundled PowerShell SDK and `-NoBrowser`, optionally
   passing your tenant, shared ref, loopback port and an existing remote repository.
4. Captures the local wizard URL and embeds the wizard in the tool.
5. Bridges external links, clipboard actions, state, completion and theme between the wizard and
   ToolBox.
6. Shows the outcome, the repository and the next steps: variables/secrets, approvers, EXPORT,
   BUILD and the first TEST deployment.
7. Remembers local folders and remote repositories you use, with their provider. Favourite them and
   launch them again in one click.

The embedded wizard is the real ALM4Dataverse wizard from the release you are running. The tool
does not reimplement or reinterpret setup.

## Project dashboard (preview)

Choose **Dashboard** beside a saved target or **Open dashboard** when an existing folder or
repository is selected. For a selected remote repository, the dashboard opens that repository;
with a local folder, it prompts you to select an existing repository. New-repository setup must
finish before its target can be opened in the dashboard. The upstream dashboard uses the configured
branches and environments to show commits, deployments, running jobs and pending approvals. It can
dispatch confirmed EXPORT/IMPORT runs and approve pending deployments. Keep the ToolBox open while
the dashboard runs. The dashboard is a preview feature provided by the latest ALM4Dataverse setup
release.

## Saved targets and remote repositories

The launch screen is target-first:

- **Existing folder** starts setup in a folder you choose. Use an empty folder for a new application
  or a clone of an existing application repository. If the folder contains `alm-config.psd1`, its
  shared source repository and ref are selected by default.
- **Existing repository** targets a GitHub or Azure DevOps repository that already exists. Setup
  clones it into its own temporary working tree, so no local checkout is required.
- **New repository** starts setup in a managed temporary workspace and skips the setup wizard's
  new/existing choice. The wizard still asks for the destination details needed to create a GitHub
  or Azure DevOps repository. This requires permission to create repositories. If you do not have
  permission, ask someone to create the repository first and then choose **Existing repository**.

The **ALM4Dataverse version** picker selects the source ref used by setup. It defaults to the standard
ALM4Dataverse GitHub repository. For Azure DevOps pipelines, you can select a custom GitHub source,
which setup mirrors into the chosen Azure Repos shared repository, or use an Azure Repos repository
in the selected project. The standard repository appears read-only; enable **Use a custom repo** to
clear and enter a custom GitHub `owner/repository` or Azure Repos repository. Prerelease versions
are hidden until **Show prereleases** is selected. Prerequisite details appear while the selected
release is being checked and when manual prerequisites are missing.

Saved targets are stored in this tool's ToolBox settings. They keep the provider, folder path or
repository identity, and a favourite flag. Clicking **Start** on a saved target launches setup
immediately with those options. A new repository is saved as soon as setup reports its identity, so
it remains available for reuse even if later setup steps fail.

Remote repository browsing needs the provider sign-in:

- GitHub uses the GitHub CLI login and requests the `workflow` scope during sign-in.
- Azure DevOps uses the cached Microsoft sign-in used by setup.

**Sign in** starts setup in a browser-only sign-in mode; after it finishes, the tool returns to the
target picker and reloads the repository list. Use **Switch account** beside the repository browser
to choose another cached GitHub or Azure DevOps account before starting setup. The selected Azure
account is used for repository browsing and carried into setup, avoiding a second account prompt.
A user who cannot sign in can still enter a repository manually. Shared-source selection requires a
setup release that accepts the `SharedRepository` and `SharedRepositoryRef` parameters; older
releases show an unsupported-version error instead of
silently ignoring the selection. The setup release that the tool runs must support the launcher
operations described in
[`docs/launcher-integration.md`](../../docs/launcher-integration.md). With an older release, the
repository browser reports that the setup version does not support launcher operations; local
folder targets continue to work.

## Requirements

- Power Platform ToolBox **Desktop 1.2.8 or later** (Windows or Linux; macOS is not supported).
- **.NET 10 runtime** or later. ToolBox looks for it in the standard install locations.
- No Dataverse connection is required to launch the tool; setup runs independently.
- **Command-line tools:** The selected setup release checks the tools it needs (such as Git or a
  provider CLI) before launch and shows which are present or missing. This check is informational:
  Start remains available, and the selected setup release remains responsible for enforcing or
  installing requirements. Requirements and automatic installation behavior can vary by version
  and provider. The checked release is pinned for the subsequent setup launch.
- Setup downloads its PowerShell modules automatically on first run.
- The worker bundles the PowerShell SDK. A separate PowerShell 7 installation is **not** required.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permissions to configure the target repository or project, Entra app registrations and
  environments.
- A development Dataverse environment and, ideally, a first non-production deployment environment.

## What this tool changes

The tool itself:

- Does not read Dataverse. The tool starts setup and embeds its wizard; all environment work happens
  inside the wizard.
- Writes the verified setup script, `.alm4dataverse/setup-worker.log` and launcher state inside the
  working folder. For a remote repository target, the tool creates a per-target workspace under the
  current user's local application data instead of writing into a checkout. Do not commit the setup
  script, the `.alm4dataverse` folder or its handshake to source control.
- Sends no telemetry and no environment data to the publisher.

The embedded setup wizard can make real changes when you apply them:

- create or configure GitHub/Azure DevOps repositories, branches, workflows or pipelines;
- create Entra application registrations, federated credentials or client secrets;
- create provider environments, variable groups, secrets and deployment checks;
- commit generated files and open pull requests;
- add an application user to Dataverse and assign the System Administrator role;
- change `alm-config.psd1`, connections, environment values, process ownership and other settings.

Nothing is applied silently. Review the wizard's preview and confirmations. ALM4Dataverse does not
roll back a partially applied run; if setup fails or you stop it, inspect what was created before
retrying.

The dashboard can dispatch provider workflows or pipelines and approve pending deployments after
confirmation. Stopping the dashboard does not cancel operations already dispatched to the provider.

## Security and privacy

- **Verified script.** The worker downloads the release asset and compares its SHA-256 with the
  digest published by the GitHub API. A mismatch aborts before setup runs.
- **Native worker consent.** The setup worker is native code and runs as you. The tool explains
  the permission before connecting; ToolBox asks for consent, which is remembered for this plugin
  version after a successful connection. An updated plugin asks you to review the permission again.
  The worker runs only the pinned setup script with validated arguments; it does not expose a
  general command runner.
- **Loopback only.** The wizard is served on `http://127.0.0.1:<port>` with a short-lived token. The
  tool's only content-security-policy exception is `frame-src http://127.0.0.1:*`, required because
  setup chooses a free port. No remote origin is framed.
- **Network access.** The .NET worker calls `api.github.com` to resolve the release and `github.com`
  release assets to download the setup script. ToolBox uses `nuget.org` to install the declared
  worker. The embedded setup then uses the provider, Microsoft sign-in and Dataverse endpoints you
  configure inside the wizard. Those native-worker calls are not browser fetches, so they are not
  CSP exceptions; the only browser exception remains loopback framing.
- **No secret storage.** The tool never stores the loopback token or setup secrets. The worker log
  redacts `token=...` values.
- **No telemetry.** Environment details, solution names and user names stay in the tool.

## First use and troubleshooting

| Symptom | What to check |
| --- | --- |
| Worker package not found | `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` must be published on nuget.org at the version in `pptb.config.json` |
| .NET runtime missing | Install the .NET 10 runtime or later in a standard location |
| Setup cannot reach GitHub | Check proxy and firewall access to `api.github.com` and `github.com` |
| Wizard links do nothing | The installed setup release predates the launcher bridge; use a setup release that includes it |
| Repository list says launcher operations are unsupported | The resolved setup release predates remote targets and launcher operations; publish/use a newer ALM4Dataverse release or use a local folder target |
| Sign-in closes without an account | Complete the browser sign-in before closing the tab; GitHub sign-in also needs the `workflow` scope |
| Setup stopped partway | Inspect the repository and provider resources before retrying; changes are not rolled back |

The tool writes a redacted setup log to `<working folder>/.alm4dataverse/setup-worker.log`.
For a remote repository target, `<working folder>` is the tool-managed workspace under the current
user's local application data. Do not run two setups against the same folder or repository at the
same time.

## Support

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the [security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

## Development

```bash
# From the repository root
npm install
npm run check
```

The changelog is at [CHANGELOG.md](./CHANGELOG.md). Release steps, required npm and NuGet secrets,
and marketplace submission are documented in [Releasing](../../docs/releasing.md).

The .NET worker:

```bash
dotnet build pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj -c Release
npm run --workspace @alm4dataverse/powerplatformtoolbox-setup pack:worker
```

To run the UI without ToolBox Desktop, use the development host. It starts the real .NET worker,
which resolves, downloads and verifies the latest ALM4Dataverse release:

```bash
# Build the worker once
dotnet build pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj -c Release

# From this folder
npm run dev:mock
```

The development host opens at `http://127.0.0.1:5173`. It injects a minimal ToolBox API, runs the
worker over a local bridge, and defaults the working folder to `.alm4dataverse-dev` at the repository
root. By default it uses the latest ALM4Dataverse release. Set `ALM4D_LOCAL_SETUP_DIRECTORY` to a
local ALM4Dataverse checkout to use its `setup-github.ps1` and `setup-azdo.ps1` instead. Override
the other defaults with `ALM4D_WORKING_DIR` or `ALM4D_WORKER_DLL`. Local setup sources are disabled
unless the worker is started with `ALM4D_ALLOW_LOCAL_SETUP=1`, which the development host sets for
you. This host is for development only; it does not test ToolBox permissions, consent or packaging.

Packaged ToolBox builds only install workers from nuget.org. To use the local worker package while
developing, run a ToolBox developer build from source with `PPTB_DEVELOPER_BUILD=1` and
`PPTB_DOTNET_LOCAL_NUGET_FEED` pointing at the feed. Power Platform ToolBox must be a developer build
for that feed to be accepted. The worker restores `PATH`/`HOME` before hosting setup because
ToolBox deliberately passes a small, fixed environment to native workers. On Windows, it combines
the Machine and User `PATH` registry values; the process-specific `PATH` is not used because of
ToolBox's worker-environment limitation. On Linux, it reads `PATH` from the direct parent process
through `/proc/<pid>/environ`. If Setup cannot read the configured source, it reports the problem
instead of querying a login shell or guessing standard tool locations. Linux exposes the parent's
initial environment, so process-time changes made after ToolBox starts may not be reflected.

To test in ToolBox Desktop:

1. Enable **Settings > Show Debug Menu**.
2. Build the tool (`npm run build --workspace @alm4dataverse/powerplatformtoolbox-setup`).
3. Use **Debug > Load Local Tool** and select `pptb/setup`.
4. Publish the worker to nuget.org, or use a ToolBox developer build with
   `PPTB_DOTNET_LOCAL_NUGET_FEED` pointing at the `local-nuget-feed` folder produced by
   `pack:worker`.

## Architecture

- `src/` — React UI, handshake validation, worker client, wizard bridge and Dataverse reference.
- `worker/Alm4Dataverse.SetupWorker/` — .NET worker that resolves, verifies and hosts the setup
  script with the PowerShell SDK.
- [`contracts/`](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/tree/main/contracts) — handshake and web-message schemas.
- [`docs/launcher-integration.md`](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/docs/launcher-integration.md) — the upstream setup changes this tool expects.

## AI Assistance

Parts of this tool were generated with GitHub Copilot and reviewed, tested, and maintained by the
contributors listed in `package.json`.

## Credits

The setup wizard, script and documentation are part of
[ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse), used under the MIT License.

## License

MIT.
