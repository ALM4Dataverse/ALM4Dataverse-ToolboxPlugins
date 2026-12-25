# ALM4Dataverse Setup and Dashboard for XrmToolBox

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) or open its project
dashboard without leaving XrmToolBox.

ALM4Dataverse provides source-controlled application lifecycle management for Microsoft Dataverse
using GitHub Actions or Azure DevOps. It exports changes from a development environment, builds
versioned deployment packages and promotes them through your environments.

This is the XrmToolBox version of ALM4Dataverse Setup and Dashboard. It runs the same setup wizard
and dashboard as the Power Platform ToolBox tool and uses the ALM4Dataverse release that matches
this plugin version.

> **Host:** XrmToolBox on Windows. The shared Power Platform ToolBox tool also supports Linux; the
> XrmToolBox host is Windows-only.

![ALM4Dataverse Setup and Dashboard in the XrmToolBox tools list](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-tools-list.png)

![XrmToolBox launcher with a demo repository selected](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-launcher.png)

![The real ALM4Dataverse setup wizard embedded in XrmToolBox](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-wizard.png)

![Saved XrmToolBox setups](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/xrmtoolbox-saved-targets.png)

## What it does

- Runs the real ALM4Dataverse setup wizard inside XrmToolBox, using the ALM4Dataverse release that
  matches this plugin version.
- Lets you create or update the shared ALM4Dataverse repository copy on its own, without an
  application repository.
- Lets you review planned changes before applying them.
- Opens the project dashboard for a selected repository.
- Opens a saved target or dashboard in one click.
- Remembers local folders, remote repositories, your favourite targets and your last selected
  options between XrmToolBox restarts and plugin updates.

To use a different ALM4Dataverse release, install the matching plugin or Power Platform ToolBox tool
version. Tool versions use the same number as the ALM4Dataverse release they use.

## Install

Install [ALM4Dataverse Setup and Dashboard](https://www.xrmtoolbox.com/plugins/Alm4Dataverse.XrmToolBox/)
from the XrmToolBox Tool Library, or install the NuGet package `Alm4Dataverse.XrmToolBox` into
XrmToolBox. The tool appears in the XrmToolBox **Tools** tab as **ALM4Dataverse Setup and
Dashboard**.

The Power Platform ToolBox Desktop version is coming soon while waiting for marketplace approval.
See [Sideload in Power Platform ToolBox](https://alm4dataverse.github.io/alm4dataverse-toolbox/stable/power-platform-toolbox-sideload/).

You do not need to connect to Dataverse before opening the tool.

## Requirements

- **Windows** with XrmToolBox **1.2026.9.78** or later.
- **Microsoft Edge WebView2 Runtime.** XrmToolBox itself uses WebView2; Windows 10/11 normally
  already has it.
- **.NET 10 runtime** for the setup worker.
- **Command-line tools:** the setup release checks the tools it needs (such as Git or a provider
  CLI) before launch and shows which are present or missing. You can continue and let setup report
  or install what it needs.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permissions to configure the target repository or project, Microsoft Entra app registrations and
  environments.

A development Dataverse environment and, ideally, a first non-production deployment environment are
recommended for the setup itself, but they are not needed to open the tool.

## Saved targets

The tool remembers targets you have used and your last selected options. You can favourite a target
to launch it again quickly.

A target is either:

- **Existing folder**: starts setup in a folder you choose. Use an empty folder for a new
  application or a clone of an existing application repository.
- **Existing repository**: targets a GitHub or Azure DevOps repository that already exists. Setup
  clones it into a temporary working tree, so no local checkout is required.
- **New repository**: starts setup in a temporary workspace and skips the new/existing choice. The
  wizard still asks for the destination details needed to create a GitHub or Azure DevOps
  repository.

For a new repository, the target is saved as soon as setup reports its identity, so it remains
available for reuse even if later setup steps fail.

You can also choose **Create shared repository** or **Update shared repository** for a one-off
shared repository run without an application repository. Neither mode is saved as a target. They
do not change an application repository or regenerate its workflow and pipeline files. After the
run, open setup in each consuming application repository and choose **Configure an existing
repository** (or **Set up a new application repository** for a new one). Select the shared
repository and the branch or version to follow when setup asks for the shared workflow repository,
then preview and apply. Setup saves the choice in `alm-config.psd1` and regenerates the workflow and
pipeline files. Repositories following a floating branch use `APPLY-CONFIG`, or setup and apply,
after later shared updates; repositories pinned to a fixed version ref must run setup, move the ref
forwards to the new version, and apply.

## Dashboard preview

Choose **Dashboard** beside a saved target or **Open dashboard** when an existing folder or
repository is selected. The dashboard opens in the same XrmToolBox tab. The dashboard is a preview
feature and can start confirmed EXPORT/IMPORT runs and approve pending deployments. Stopping the
dashboard does not cancel operations already started in the provider.

## What this tool changes

The tool itself:

- Does not read Dataverse. It starts setup and embeds its wizard; all environment work happens
  inside the wizard.
- Writes the setup script, a log with secret values removed and launcher state inside the working
  folder. For a remote repository target, the tool uses a temporary per-target workspace under the
  current user's local application data instead of writing into a checkout.
- Stores saved targets and your last selected options in XrmToolBox's settings folder.
- Sends no telemetry and no environment data to the publisher.

The embedded setup wizard can make real changes when you apply them:

- create or configure GitHub/Azure DevOps repositories, the shared ALM4Dataverse workflow
  repository or fork, branches, workflows or pipelines;
- create provider environments, variable groups, variables, secrets and deployment approvals;
- create Microsoft Entra application registrations, service principals, federated credentials or
  client secrets;
- create Dataverse application users and service-account users and grant the System Administrator
  role;
- commit generated files and open pull requests;
- change `alm-config.psd1`, connections, environment values, process ownership and other settings;
- start confirmed EXPORT/IMPORT runs and approve pending deployments from the project dashboard.

Nothing is applied silently. Review the wizard's preview and confirmations. ALM4Dataverse does not
roll back a partially applied run; if setup fails or you stop it, inspect what was created before
retrying.

## Security and privacy

- The setup wizard runs locally at `127.0.0.1` and is not loaded from a remote website.
- Each plugin release downloads only its matching ALM4Dataverse setup script and checks the file
  before running it. The setup script runs as you through a local worker and is not a general
  command runner.
- The tool does not store setup secrets or the local wizard access token. The worker log removes
  secret values such as access tokens.
- The tool sends no telemetry. Environment details, solution names and user names stay in the tool.
  No publisher-operated service is contacted.

The local worker and embedded setup wizard contact only the services needed for setup:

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
| Tool does not appear in XrmToolBox | Confirm the package installed correctly, then restart XrmToolBox. Check the XrmToolBox log if it still does not appear. |
| Tool reports a missing component or does not start | Update to the latest published plugin version. If it still fails, report the issue and include the log file path. |
| .NET runtime missing | Install the .NET 10 runtime or later and restart XrmToolBox. |
| WebView2 error | Install the Microsoft Edge WebView2 Runtime and restart XrmToolBox. |
| Setup cannot reach GitHub or Azure DevOps | Check proxy and firewall access to the provider endpoints in the network table above. |
| Links in the wizard do not open | Update to the latest plugin or setup version, or copy the URL from the wizard and open it in your browser. |
| Repository list says launcher operations are unsupported | Update to the latest ALM4Dataverse release or enter the repository details manually. |
| Setup stopped partway | Inspect the repository and provider resources before retrying; changes are not rolled back. |

The tool writes a log with secret values removed to `<working folder>/.alm4dataverse/setup-worker.log`.
Include that file and its path when reporting a setup problem.

## AI Assistance

Parts of this tool were generated with GitHub Copilot and reviewed, tested and maintained by the
contributors listed in the repository. The shared setup wizard is the same one used by the Power
Platform ToolBox tool.

## Support

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

## License

MIT. See
[LICENSE](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/LICENSE).
