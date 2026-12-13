# ALM4Dataverse Setup and Dashboard for XrmToolBox

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) or open its project
dashboard without leaving XrmToolBox.

This is the XrmToolBox companion to the Power Platform ToolBox tool in
[`pptb/setup`](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/tree/main/pptb/setup).
It reuses the same React launcher, the same launcher contracts and the same verified `.NET 10`
setup worker, so both hosts behave the same way and run the same pinned ALM4Dataverse release.

> **Host:** XrmToolBox on Windows. The shared Power Platform ToolBox tool also supports Linux; the
> XrmToolBox host is Windows-only.

![ALM4Dataverse Setup and Dashboard in the XrmToolBox tools list](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-tools-list.png)

![XrmToolBox launcher with a demo repository selected](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-launcher.png)

![The real ALM4Dataverse setup wizard embedded in XrmToolBox](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-wizard.png)

![Saved XrmToolBox setups](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-saved-targets.png)

## What it does

1. Uses the ALM4Dataverse release pinned by this plugin version. The version list contains only that
   release; setup does not follow `latest`, `stable` or a folder's `alm-config.psd1` source override.
2. Downloads `setup-github.ps1` or `setup-azdo.ps1` from that exact release and verifies the embedded
   SHA-256 before running it.
3. Hosts the setup script in the shared `.NET 10` worker with the bundled PowerShell SDK,
   optionally passing your tenant, loopback port and an existing remote repository.
4. Captures the local wizard URL and embeds the real ALM4Dataverse wizard in the tool.
5. Bridges external links, clipboard actions, state, completion and theme between the wizard and the
   host.
6. Shows the outcome, the repository and the next steps: variables/secrets, approvers, EXPORT, BUILD
   and the first TEST deployment.
7. Remembers local folders and remote repositories you use, with their provider. Favourite them and
   launch them again in one click.
8. Remembers the last selected options so the launcher opens where you left it.

The embedded wizard is the real ALM4Dataverse wizard from the pinned release. The tool does not
reimplement or reinterpret setup. To use a different ALM4Dataverse release, install the matching
plugin or Power Platform ToolBox tool version. Tool versions use the same number as the
ALM4Dataverse release they pin.

## Install

Install **ALM4Dataverse Setup and Dashboard** from the XrmToolBox Tool Library, or install the
NuGet package `Alm4Dataverse.XrmToolBox` into XrmToolBox. The tool appears in the XrmToolBox
**Tools** tab as **ALM4Dataverse Setup and Dashboard**.

The package contains the plugin assembly plus the shared web UI under
`Plugins/Alm4Dataverse.XrmToolBox/`. XrmToolBox extracts the package into its Plugins folder. The
setup worker is downloaded separately from NuGet on first use and cached under
`%LOCALAPPDATA%\ALM4Dataverse\Toolbox\workers`.

## Requirements

- **Windows** with XrmToolBox **1.2026.9.78** or later.
- **Microsoft Edge WebView2 Runtime.** XrmToolBox itself uses WebView2; Windows 10/11 normally
  already has it.
- **.NET 10 runtime** for the shared setup worker. The worker is the same NuGet tool used by the
  Power Platform ToolBox companion.
- **No Dataverse connection is required to launch the tool.** It implements XrmToolBox's
  `INoConnectionRequired` marker, so it opens straight into the launcher without prompting for an
  environment. That matches XrmToolBox's validation requirement for tools that can work
  independently of Dataverse.
- **Command-line tools:** The pinned setup release checks the tools it needs (such as Git or a
  provider CLI) before launch and shows which are present or missing. This check is informational:
  Start remains available, and the pinned setup release remains responsible for enforcing or
  installing requirements.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permissions to configure the target repository or project, Entra app registrations and
  environments.

A development Dataverse environment and, ideally, a first non-production deployment environment are
recommended for the setup itself, but they are not needed to open the tool.

## Saved targets and profiles

Saved targets are stored in XrmToolBox's standard settings folder through `SettingsManager` (the
`Alm4Dataverse.XrmToolBox` settings XML). They keep the provider, folder path or repository
identity, and a favourite flag. The last selected target kind, provider, tenant and port are stored
as the "last plan". Both survive XrmToolBox restarts and plugin updates.

A target is either:

- **Existing folder** - starts setup in a folder you choose. Use an empty folder for a new
  application or a clone of an existing application repository. Setup still runs the pinned
  ALM4Dataverse release; a different shared source or ref in `alm-config.psd1` is ignored.
- **Existing repository** - targets a GitHub or Azure DevOps repository that already exists. Setup
  clones it into its own temporary working tree, so no local checkout is required.
- **New repository** - starts setup in a managed temporary workspace and skips the setup wizard's
  new/existing choice. The wizard still asks for the destination details needed to create a GitHub
  or Azure DevOps repository.

For a new repository, the target is saved as soon as setup reports its identity, so it remains
available for reuse even if later setup steps fail.

## Worker NuGet source

By default the tool downloads `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` from nuget.org. The
XrmToolBox **Settings** button for this tool lets you set a different NuGet v3 service index or a
local folder feed. The environment variable `ALM4D_WORKER_NUGET_SOURCE` also overrides the source
(for example in CI or enterprise deployments). The source is used only to resolve and download the
worker package; the worker still verifies the ALM4Dataverse setup script against the SHA-256 embedded
in that worker.

## Dashboard preview

Choose **Dashboard** beside a saved target or **Open dashboard** when an existing folder or
repository is selected. The dashboard opens in the same embedded host. It can dispatch confirmed
EXPORT/IMPORT runs and approve pending deployments. Stopping the dashboard does not cancel
operations already dispatched to the provider.

## What this tool changes

The tool itself:

- Does not read Dataverse. It starts setup and embeds its wizard; all environment work happens
  inside the wizard.
- Writes the verified setup script, `.alm4dataverse/setup-worker.log` and launcher state inside the
  working folder. For a remote repository target, the worker creates a per-target workspace under
  the current user's local application data instead of writing into a checkout.
- Stores saved targets and the last plan in XrmToolBox's settings folder.
- Sends no telemetry and no environment data to the publisher.

The embedded setup wizard can make real changes when you apply them:

- create or configure GitHub/Azure DevOps repositories, the shared ALM4Dataverse workflow
  repository or fork, branches, workflows or pipelines;
- create provider environments, variable groups, variables, secrets and deployment approvals;
- create Entra application registrations, service principals, federated credentials or client
  secrets;
- create Dataverse application users and service-account users and grant the System Administrator
  role;
- commit generated files and open pull requests;
- change `alm-config.psd1`, connections, environment values, process ownership and other settings;
- dispatch confirmed EXPORT/IMPORT runs and approve pending deployments from the project dashboard.

Nothing is applied silently. Review the wizard's preview and confirmations. ALM4Dataverse does not
roll back a partially applied run; if setup fails or you stop it, inspect what was created before
retrying.

## Security and privacy

- **Pinned script.** The worker carries the exact ALM4Dataverse release tag and expected SHA-256 for
  both provider scripts. It downloads that release only and aborts before setup if the file does not
  match. The pin moves only with a new plugin release.
- **Same worker as Power Platform ToolBox.** The plugin does not expose a general command runner.
  It runs the pinned setup script with validated arguments.
- **Loopback only.** The launcher and the embedded wizard are served on `http://127.0.0.1:<port>`.
  The tool's local static UI server binds only to the loopback interface on an ephemeral port.
- **No secret storage.** The tool never stores the loopback token or setup secrets. The worker log
  redacts `token=...` values.
- **No telemetry.** Environment details, solution names and user names stay in the tool. No
  publisher-operated service is contacted.

The native worker and the embedded setup wizard contact only the services needed for setup:

| Service | Endpoints |
| --- | --- |
| GitHub | `github.com`, `api.github.com`, `raw.githubusercontent.com` |
| Azure DevOps | `dev.azure.com`, `vssps.dev.azure.com`, `vsrm.dev.azure.com` |
| Microsoft sign-in | `login.microsoftonline.com` |
| Dataverse | the environment URL, such as `https://<org>.crm.dynamics.com` |

The setup script may also contact the package or extension sources it needs for the tools you choose.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Tool does not appear | Confirm `Alm4Dataverse.XrmToolBox.dll` is directly in the XrmToolBox `Plugins` folder and the UI is in `Plugins\Alm4Dataverse.XrmToolBox\ui`. |
| Worker package not found | Confirm `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` is available at the configured source and version. |
| .NET runtime missing | Install the .NET 10 runtime in a standard location and restart XrmToolBox. |
| WebView2 error | Install the Microsoft Edge WebView2 Runtime and restart XrmToolBox. |
| Setup cannot reach GitHub | Check proxy and firewall access to `api.github.com`, `github.com` and `raw.githubusercontent.com`. |
| Wizard links do nothing | Use a setup release that includes the launcher bridge; the tool bridges external links through XrmToolBox. |
| Repository list says launcher operations are unsupported | Use a newer ALM4Dataverse release or enter the repository manually. |
| Setup stopped partway | Inspect the repository and provider resources before retrying; changes are not rolled back. |

The tool writes a redacted setup log to `<working folder>/.alm4dataverse/setup-worker.log`. The
worker also writes a short diagnostic line to XrmToolBox's log through the plugin logger.

## Development

From the repository root:

```powershell
npm ci
pwsh -File xrmtoolbox/setup/build.ps1
```

`build.ps1` builds the shared React UI, copies it into the plugin's `ui` folder, builds the
`.NET Framework 4.8` plugin with the repository version, and creates
`artifacts/xrmtoolbox/Alm4Dataverse.XrmToolBox.<version>.nupkg`.

The C# core is shared with the worker:

- `shared/Alm4Dataverse.Toolbox.Core` - contracts, validation, request building and saved-target
  helpers used by both the worker and the plugin.
- `xrmtoolbox/setup/Alm4Dataverse.XrmToolBox` - the XrmToolBox plugin, WebView2 host shim, JSON-RPC
  worker client and settings store.

The end-to-end test harness is in
[`scripts/test-xrmtoolbox-e2e.ps1`](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/scripts/test-xrmtoolbox-e2e.ps1).
It builds a local NuGet feed and an XrmToolBox custom repository, installs the tool through the real
XrmToolBox Tool Library code, opens an isolated XrmToolBox instance and drives the UI through the
WebView2 CDP endpoint. It verifies repository listing, setup start/display, stop and saved-target
persistence.

## AI Assistance

Parts of this tool were generated with GitHub Copilot and reviewed, tested, and maintained by the
contributors listed in the repository. The shared React UI and worker are the same artifacts used
by the Power Platform ToolBox tool.

## Support

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

## License

MIT. See
[LICENSE](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/LICENSE).
