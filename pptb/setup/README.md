# ALM Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard without leaving Power Platform ToolBox.

The tool runs ALM4Dataverse's setup wizard in a ToolBox tab. It does not replace the wizard or
silently apply its planned changes.

> **Host:** Power Platform ToolBox Desktop. The VS Code extension cannot start the native setup
> worker or embed the loopback wizard.

> **XrmToolBox companion:** The same launcher and worker are available for XrmToolBox on Windows in
> [`xrmtoolbox/setup`](../../xrmtoolbox/setup). Both hosts share the contracts, React UI and released
> setup worker.

![Permission notice shown before the native setup worker starts](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/worker-permission.png)

![ALM Setup and Dashboard main page with a new repository target selected](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/setup-launcher.png)

## Install

Install **ALM Setup and Dashboard** (published by ALM4Dataverse) from the Power Platform ToolBox
marketplace. If the marketplace listing is not available yet, install
`@alm4dataverse/powerplatformtoolbox-setup` from **Debug > Install from npm**.

Before connecting to the setup worker, the tool explains why permission is needed and waits for you
to continue. Continuing downloads the required tools to temporary ToolBox files; ToolBox then shows
its native-worker consent prompt. After consent, the tool checks your sign-in, workspace and setup
requirements. These checks do not start a setup run. No Dataverse connection is required in
ToolBox.

## What setup does

Setup uses the ALM4Dataverse project: it downloads and verifies the provider-specific setup script,
then embeds that release's wizard in ToolBox. The setup version selector accepts stable releases
from **1.34.0 or later**; the tool is not pinned to one release.

Choose a target:

- **Existing folder** starts setup in a folder you choose. Use an empty folder for a new application
  or a clone of an existing application repository.
- **Existing repository** clones an existing GitHub or Azure DevOps repository into a managed
  temporary workspace.
- **New repository** starts setup in a managed temporary workspace and lets the wizard create the
  destination repository. This requires permission to create repositories.

The shared ALM4Dataverse source defaults to its standard GitHub repository and the `stable` ref.
Azure DevOps setups can instead use a custom GitHub source or an Azure Repos repository in the
selected project. Saved targets keep their provider and target details for reuse.

![A saved setup with actions to start setup or open its dashboard](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/saved-target-actions.png)

## Review every change

Setup can create or update repositories, branches, workflows, pipelines, variable groups,
environment variables and secrets. It can also configure Entra app registrations and identities,
create Dataverse application users, grant the System Administrator role, commit files and open pull
requests.

**Preview is required before setup can apply its deferred changes.** Preview lists the actions that
remain to be made, with the target and relevant values where they are safe to show. Secret values
are hidden. Changing the repository or project, tenant, environments or setup scope invalidates the
preview and requires a new review.

The Apply confirmation repeats the same action hierarchy and names the repository or project,
tenant, affected Dataverse environments and number of actions. Review that list and the recovery
warnings before choosing **Yes, apply changes**.

Some setup operations happen earlier, after their own point-of-action confirmation and before
Preview. For example, setup may create a new repository or Entra app registration while collecting
the setup choices. These completed actions are reported in the results; they are not deferred
Preview actions.

An optional backup branch is offered only when setup will rewrite or reset history in the shared
ALM4Dataverse workflow repository. It does not back up the application repository or provider
resources.

Setup can leave partial changes if it fails or is stopped. ALM4Dataverse does not automatically
roll back completed work. You are responsible for being able to roll back changes if needed; check
your backups before proceeding. The results show actions completed during setup, completed actions,
failures, actions not run and outcomes that could not be confirmed. Inspect the target before
retrying.

The dashboard can dispatch confirmed EXPORT/IMPORT runs and approve pending deployments. Stopping
the dashboard does not cancel operations already dispatched to the provider.

## Safety screenshots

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
deployments, running jobs and pending approvals for the configured branches and environments.

![ALM4Dataverse project dashboard preview](https://raw.githubusercontent.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/main/docs/images/project-dashboard-preview.png)

## Requirements

- Power Platform ToolBox **Desktop 1.2.8 or later** on Windows or Linux. macOS is not supported.
- **.NET 10 runtime** or later.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permission to configure the target repository or project, Entra app registrations and
  Dataverse environments.
- A development Dataverse environment and, ideally, a first non-production deployment environment.

Setup checks for the command-line tools it needs and reports what is present or missing. Requirements
and automatic installation behavior can vary by setup release and provider.

## Security and privacy

- **Verified setup script:** the worker checks the downloaded release asset against the SHA-256
  digest published by GitHub. A mismatch stops setup before it runs.
- **Native worker consent:** the worker runs as you. ToolBox asks for permission before it starts;
  the tool runs the validated setup script, not a general command runner.
- **Loopback wizard:** the embedded wizard is served from `127.0.0.1` with a short-lived token. No
  remote page is embedded.
- **Secret values:** the preview and confirmation identify secret changes without displaying their
  values. The tool does not store setup secrets or the loopback token.
- **No telemetry:** the tool sends no telemetry. Environment details and user names are not sent to
  the publisher.
- **Dataverse access:** the ToolBox launcher itself does not read Dataverse. The setup wizard uses
  the provider, Microsoft sign-in and Dataverse endpoints you configure.

The tool writes the verified setup script and a redacted worker log in its working folder. For a
remote repository target, the tool uses a managed local workspace instead of writing to a checkout.
Do not commit the `.alm4dataverse` working state to source control.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Worker package not found | Update to a published tool version whose worker is available from NuGet. |
| .NET runtime missing | Install the .NET 10 runtime or later. |
| Setup cannot reach GitHub | Check proxy and firewall access to `api.github.com` and `github.com`. |
| Repository list is unavailable | Sign in to the selected provider or enter the repository details manually. |
| Setup stopped partway | Inspect the action results and target resources before retrying; completed changes are not rolled back. |
| Wizard links do nothing | Update the tool and use an ALM4Dataverse release that supports the embedded launcher. |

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
[Development and maintenance](../../docs/development.md).
