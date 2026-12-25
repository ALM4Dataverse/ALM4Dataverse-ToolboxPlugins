# ALM4Dataverse Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard without leaving Power Platform ToolBox.

ALM4Dataverse provides source-controlled application lifecycle management for Microsoft Dataverse
using GitHub Actions or Azure DevOps. It exports changes from a development environment, builds
versioned deployment packages and promotes them through your environments.

The tool runs ALM4Dataverse's setup wizard in a ToolBox tab. It does not replace the wizard or
silently apply its planned changes.

> **Host:** Power Platform ToolBox Desktop on Windows or Linux. For XrmToolBox on Windows, install
> [ALM4Dataverse Setup and Dashboard](https://www.xrmtoolbox.com/plugins/Alm4Dataverse.XrmToolBox/)
> from the XrmToolBox Tool Library.

![Permission notice shown before the native setup worker starts](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/worker-permission.png)

![ALM4Dataverse Setup and Dashboard main page with the pinned release](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-launcher.png)

## Install

**Power Platform ToolBox Desktop is coming soon.** **ALM4Dataverse Setup and Dashboard** (published
by ALM4Dataverse) has been submitted to the Power Platform ToolBox marketplace and is waiting for
approval. Until it is approved, [sideload the tool](https://alm4dataverse.github.io/alm4dataverse-toolbox/stable/power-platform-toolbox-sideload/)
into Power Platform ToolBox Desktop. Sideloading needs Node.js with npm or pnpm on your `PATH`.

Before the setup wizard opens, the tool explains why permission is needed and waits for you to
continue. ToolBox then shows its native-worker consent prompt. After consent, the tool checks your
sign-in, workspace and setup requirements. These checks do not start a setup run. No Dataverse
connection is required in ToolBox.

## What setup does

Each tool version uses one matching ALM4Dataverse release. The launch screen shows that release,
and setup always uses it. To use a different ALM4Dataverse release, install the tool version with
the same number. Setup downloads the release's setup script and checks it before starting.

Choose a target:

- **Existing folder**: starts setup in a folder you choose. Use an empty folder for a new
  application or a clone of an existing application repository.
- **Existing repository**: clones an existing GitHub or Azure DevOps repository into a temporary
  workspace managed by the tool.
- **New repository**: starts setup in a temporary workspace managed by the tool and lets the wizard
  create the destination repository. This requires permission to create repositories.
- **Create shared repository**: starts the shared-repository workflow without an application
  repository. The wizard creates and seeds a shared ALM4Dataverse repository copy from upstream.
- **Update shared repository**: starts the shared-repository workflow for an existing shared
  repository copy without opening an application repository.

Setup runs the ALM4Dataverse wizard for the release matched to this tool version. Saved targets
keep their provider and target details for reuse.

Shared repository only modes do not open or change an application repository or regenerate its
workflow and pipeline files. After they finish, open setup in each consuming application repository
and choose **Configure an existing repository** (or **Set up a new application repository** for a
new one). Select the shared repository and the branch or version to follow when setup asks for the
shared workflow repository, then preview and apply. Setup saves the choice in `alm-config.psd1` and
regenerates the workflow and pipeline files. Repositories following a floating branch use
`APPLY-CONFIG`, or setup and apply, after later shared updates; repositories pinned to a fixed
version ref must run setup, move the ref forwards to the new version, and apply.

![A saved setup with actions to start setup or open its dashboard](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/saved-target-actions.png)

![Creating a shared repository without an application repository](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-create-shared-repository.png)

![Updating a shared repository without an application repository](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-update-shared-repository.png)

## What this tool changes

This section lists every kind of change the tool and its embedded setup wizard can make. Nothing
outside this list is changed silently.

**Provider repositories and delivery**

- Creates or configures GitHub or Azure DevOps application repositories, and the shared
  ALM4Dataverse workflow repository or fork.
- Commits files and configuration, creates branches, and opens or updates pull requests.
- Adds or updates GitHub Actions workflows and Azure Pipelines YAML files and registrations.
- Creates or updates repository and pipeline permissions, branch access and service connections.

**Provider configuration**

- Creates or updates GitHub environments and Azure DevOps environments.
- Creates or updates variable groups, repository/environment variables and secret names. Secret
  values are written to the provider but are never displayed back.
- Configures OIDC (workload identity federation) settings and deployment approvals.

**Microsoft Entra and Dataverse**

- Creates Microsoft Entra app registrations, service principals and federated credentials, and
  may generate client secrets.
- Creates Dataverse application users and service-account users.
- Grants the System Administrator role to the configured application and service-account users in
  the selected Dataverse environments.

**Local files**

- Writes the setup script, a log with secret values removed, and launcher state under
  `.alm4dataverse` in the working folder or a managed temporary workspace.

**Dashboard actions**

- The project dashboard can start confirmed EXPORT and IMPORT runs and approve pending deployments.
  Stopping the dashboard does not cancel operations already started in the provider.

**Preview is required before setup can apply its deferred changes.** Preview lists the actions that
remain to be made, with the target and relevant values where they are safe to show. Secret values
are hidden. Changing the repository or project, tenant, environments or setup scope invalidates the
preview and requires a new review.

The Apply confirmation repeats the same action list and names the repository or project, tenant,
affected Dataverse environments and number of actions. Review that list and the recovery warnings
before choosing **Yes, apply changes**.

Some setup operations happen earlier, after their own point-of-action confirmation and before
Preview. For example, setup may create a new repository or Microsoft Entra app registration while
collecting the setup choices. These earlier actions are reported in the results; they are not
deferred Preview actions.

An optional backup branch is offered only when setup will rewrite or reset history in the shared
repository that holds ALM4Dataverse's workflow or pipeline files. It does not back up the application
repository or provider resources.

Setup can leave partial changes if it fails or is stopped. ALM4Dataverse does not automatically
roll back completed work. You are responsible for being able to roll back changes if needed; check
your backups before proceeding. The results show actions completed before Preview, actions completed
when you applied, failures, actions not run and outcomes that could not be confirmed. Inspect the
target before retrying.

## Preview, apply and results screenshots

These screenshots use fictional example data. The embedded wizard supports both GitHub Actions and
Azure DevOps.

### GitHub Actions

![GitHub Actions preview listing planned repository, environment, variable, identity, Dataverse and file changes](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-preview-github.png)

![GitHub Actions Apply confirmation repeating the reviewed actions and recovery warnings](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-apply-github.png)

![GitHub Actions setup results showing completed and previously completed actions](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-results-github.png)

### Azure DevOps

![Azure DevOps preview listing planned repository, pipeline, variable group, identity, Dataverse and file changes](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-preview-azure-devops.png)

![Azure DevOps Apply confirmation repeating the reviewed actions and recovery warnings](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-apply-azure-devops.png)

![Azure DevOps setup results showing completed and previously completed actions](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-results-azure-devops.png)

### Recovery and backups

![Optional backup branch confirmation shown only before rewriting shared workflow repository history](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-backup-confirmation.png)

![Stopped setup results showing completed, not-run and unconfirmed actions](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-results-stopped.png)

## Project dashboard

Choose **Dashboard** beside a saved target or **Open dashboard** when an existing folder or
repository is selected. For a selected remote repository, the dashboard opens that repository; with
a local folder, it prompts you to select an existing repository. The dashboard shows commits,
deployments, running jobs and pending approvals for the configured branches and environments. This
is a preview feature.

![ALM4Dataverse project dashboard preview](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/project-dashboard-preview.png)

## Requirements

- Power Platform ToolBox **Desktop 1.2.8 or later** on Windows or Linux. macOS is not supported.
- **.NET 10 runtime** or later.
- For sideloading before marketplace approval, Node.js with npm or pnpm on your `PATH`.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permission to configure the target repository or project, Microsoft Entra app registrations and
  Dataverse environments.
- A development Dataverse environment and, ideally, a first non-production deployment environment.

Setup checks for the command-line tools it needs and reports what is present or missing. Requirements
and automatic installation behavior can vary by setup release and provider.

## Security and privacy

- The setup wizard runs locally on your computer at `127.0.0.1` and is not loaded from a remote
  website.
- Each tool release downloads only its matching ALM4Dataverse setup script and checks the file
  before running it. The script runs as you through a native worker after you approve ToolBox's
  consent prompt. It is not a general command runner.
- ToolBox asks for permission before the local worker starts.
- The preview and confirmation identify secret changes without displaying their values. The tool
  does not store setup secrets or the local wizard access token.
- The tool sends no telemetry. Environment details and user names are not sent to the publisher.
- The ToolBox launcher itself does not read Dataverse. The setup wizard uses the provider, Microsoft
  sign-in and Dataverse endpoints you configure.

### Network access

The local worker and embedded setup wizard contact only the services needed for setup:

| Service | Endpoints |
| --- | --- |
| GitHub | `github.com`, `api.github.com`, `raw.githubusercontent.com` |
| Azure DevOps | `dev.azure.com`, `vssps.dev.azure.com`, `vsrm.dev.azure.com` |
| Microsoft sign-in | `login.microsoftonline.com` |
| Dataverse | the environment URL, such as `https://<org>.crm.dynamics.com` |

The setup script may also contact the package or extension sources it needs for the tools you choose.
No publisher-operated service is contacted.

The tool writes the setup script and a log with secret values removed in its working folder. For a
remote repository target, the tool uses a temporary local workspace instead of writing to a
checkout. Do not commit the `.alm4dataverse` working state to source control. If you need to report a
problem, include the log file path from that folder.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The tool does not start or reports a missing component | Update to the latest published tool version. If it still fails, report the issue and include the log file path. |
| .NET runtime missing | Install the .NET 10 runtime or later and restart ToolBox. |
| Setup cannot reach GitHub or Azure DevOps | Check proxy and firewall access to the provider endpoints in the network table above. |
| Repository list is unavailable | Sign in to the selected provider or enter the repository details manually. |
| Setup stopped partway | Inspect the action results and target resources before retrying; completed changes are not rolled back. |
| Links in the wizard do not open | Update to the latest tool version, or copy the URL from the wizard and open it in your browser. |

## Support

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

## AI assistance

Parts of this tool were generated with GitHub Copilot and reviewed, tested and maintained by the
contributors listed in `package.json`.

## Credits and license

The setup wizard, script and documentation are part of
[ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse), used under the MIT License.
This tool is also licensed under the MIT License.

## Development and maintenance

Maintainer and contributor instructions are in
[Development and maintenance](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/docs/development.md).
