# ALM4Dataverse Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard inside [Power Platform ToolBox](https://www.powerplatformtoolbox.com/) or
XrmToolBox.

ALM4Dataverse provides source-controlled application lifecycle management for Microsoft Dataverse
using GitHub Actions or Azure DevOps. It exports changes from a development environment, builds
versioned deployment packages and promotes them through your environments.

Read the versioned documentation at [alm4dataverse.github.io/alm4dataverse-toolbox](https://alm4dataverse.github.io/alm4dataverse-toolbox/).

## Install

- **XrmToolBox (Windows):** install **ALM4Dataverse Setup and Dashboard** from the XrmToolBox
  Tool Library. You can open the tool without connecting to Dataverse first.
- **Power Platform ToolBox Desktop (Windows or Linux, coming soon):** **ALM4Dataverse Setup and
  Dashboard** is waiting for approval for the ToolBox marketplace. Until it is approved, you can
  [sideload the tool](docs/power-platform-toolbox-sideload.md) into Power Platform ToolBox
  Desktop.

Both apps use the same setup wizard and project dashboard. Your saved targets are kept between
sessions.

## Requirements

- **XrmToolBox 1.2026.9.78 or later** on Windows, or **Power Platform ToolBox Desktop 1.2.8 or
  later** on Windows or Linux (macOS is not supported). Side-loading in Power Platform ToolBox
  Desktop also needs Node.js with npm or pnpm.
- **.NET 10 runtime** or later.
- Network access to GitHub or Azure DevOps, Microsoft sign-in and Dataverse services.
- Permission to configure the target repository or project, Microsoft Entra app registrations and
  Dataverse environments.
- A development Dataverse environment and, ideally, a first non-production deployment environment.
- For XrmToolBox, the Microsoft Edge WebView2 Runtime.

## Review changes before applying

Setup asks for the choices it needs and then shows the remaining planned changes in **Preview**
before applying them. A few actions, such as creating a repository or Microsoft Entra app
registration, happen earlier after their own confirmation; those completed actions are reported
in the results. You must review Preview before applying deferred changes, and the review is cleared
if the target or setup scope changes.

## Shared repository only

You do not need an application repository to create or update the shared ALM4Dataverse repository
that holds the reusable workflows, actions and pipelines:

- **Create shared repository**: creates a GitHub fork or private repository, or an Azure Repos
  repository, seeds it from upstream and configures the GitHub Actions access policy. Preview shows
  the planned creation; Apply creates and seeds the repository.
- **Update shared repository**: checks an existing shared repository copy against upstream and
  applies the selected update strategy after Preview and Apply.

Neither mode opens or changes an application repository or regenerates its workflow and pipeline
files. No local checkout is needed. After either mode finishes, open setup in each consuming
application repository and choose **Configure an existing repository** (or **Set up a new
application repository** for a new one). Select the shared repository and the branch or version to
follow when setup asks for the shared workflow repository, then preview and apply. Setup saves the
choice in `alm-config.psd1` and regenerates the workflow and pipeline files. Repositories that
follow a floating branch use `APPLY-CONFIG`, or setup and apply, after later shared updates.
Repositories pinned to a fixed version ref must run setup, move the ref forwards to the new version,
and apply.

## Confirm and apply

The confirmation repeats the repository or project, tenant, affected Dataverse environments and
planned actions. Secret values are never displayed.

When setup needs to rewrite or reset history in the shared repository that holds ALM4Dataverse's
workflow or pipeline files (separate from your application repository), it offers an optional backup
branch in that shared repository first. The backup does not include your application repository or
provider resources.

## Setup results

The results show actions completed earlier during setup, actions completed when you applied,
failures, skipped actions and outcomes that could not be confirmed. A failed or stopped setup can
leave changes in place. Setup does not automatically roll them back, so inspect the target and
restore from backups or your provider if needed before retrying.

## Screenshots

![Permission notice shown before setup starts](./docs/images/worker-permission.png)

![ALM4Dataverse Setup and Dashboard main page](./docs/images/setup-launcher.png)

![Creating a shared repository without an application repository](./docs/images/setup-create-shared-repository.png)

![Updating a shared repository without an application repository](./docs/images/setup-update-shared-repository.png)

![The setup wizard embedded in Power Platform ToolBox](./docs/images/setup-wizard-in-ppbt.png)

![GitHub setup preview showing the reviewed changes](./docs/images/setup-preview-github.png)

![Azure DevOps setup preview showing the reviewed changes](./docs/images/setup-preview-azure-devops.png)

![The GitHub confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-github.png)

![The Azure DevOps confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-azure-devops.png)

![Setup results show completed, pending and unconfirmed actions](./docs/images/setup-results-stopped.png)

![XrmToolBox launcher with a demo repository selected](./docs/images/xrmtoolbox-launcher.png)

![The setup wizard embedded in XrmToolBox](./docs/images/xrmtoolbox-wizard.png)

![Saved XrmToolBox setups](./docs/images/xrmtoolbox-saved-targets.png)

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| .NET runtime missing | Install the .NET 10 runtime or later and restart the app. |
| Setup cannot reach GitHub or Azure DevOps | Check proxy and firewall access to the provider endpoints, Microsoft sign-in and your Dataverse environment. |
| Repository list is unavailable | Sign in to the selected provider or enter the repository details manually. |
| Setup stopped partway | Inspect the results and target resources before retrying; completed changes are not rolled back. |
| Links in the wizard do not open | Update to the latest tool version, or copy the URL from the wizard and open it in your browser. |
| The tool does not start or reports a missing component | Update to the latest published tool version. If it still fails, report the issue and include the worker log path. |

## Support and license

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

This repository is licensed under the MIT License. See [LICENSE](./LICENSE).
