# ALM4Dataverse Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard inside [Power Platform ToolBox](https://www.powerplatformtoolbox.com/) or
XrmToolBox.

Read the versioned documentation at [alm4dataverse.github.io/alm4dataverse-toolbox](https://alm4dataverse.github.io/alm4dataverse-toolbox/).

Install **ALM4Dataverse Setup and Dashboard**, published by ALM4Dataverse, from the ToolBox
marketplace, or install **ALM4Dataverse Setup and Dashboard** (`Alm4Dataverse.XrmToolBox`) from the
XrmToolBox Tool Library. For installation details, requirements and troubleshooting, see the
[Power Platform ToolBox user guide](./pptb/setup/README.md) or the
[XrmToolBox user guide](./xrmtoolbox/setup/Alm4Dataverse.XrmToolBox/README.md).

## Hosts

| Host | Tool | Pinned release |
| --- | --- | --- |
| Power Platform ToolBox Desktop | [ALM4Dataverse Setup and Dashboard](./pptb/setup/README.md) | Same version as the tool |
| XrmToolBox (Windows) | [ALM4Dataverse Setup and Dashboard for XrmToolBox](./xrmtoolbox/setup/Alm4Dataverse.XrmToolBox/README.md) | Same version as the tool |

Both hosts reuse the same React launcher, launcher contracts and verified `.NET 10` setup worker,
pinned to the same ALM4Dataverse release. The XrmToolBox tool opens without a Dataverse connection
and persists saved targets through XrmToolBox's settings manager.

The XrmToolBox **Tools** tab lists the companion as **ALM4Dataverse Setup and Dashboard**:

![ALM4Dataverse Setup and Dashboard in the XrmToolBox tools list](./docs/images/xrmtoolbox-tools-list.png)

## Review changes before applying

The embedded setup wizard lists the pending changes in **Preview**. It requires a successful
preview before applying and invalidates that review if the target or setup scope changes. The
confirmation repeats the repository or project, tenant, affected Dataverse environments and planned
actions. Secret values are never displayed.

Some choices make changes earlier, after their own confirmation and before Preview. The result view
identifies work completed during setup as well as work that completed, failed, was not run or could
not be confirmed. A failed or stopped setup can leave completed changes in place; you are
responsible for checking backups and arranging any rollback.

An optional backup branch is offered only when setup will rewrite or reset history in the shared
ALM4Dataverse workflow repository. It does not back up the application repository or provider
resources.

## Screenshots

![Permission notice shown before the native setup worker starts](./docs/images/worker-permission.png)

![ALM4Dataverse Setup and Dashboard main page with the pinned release](./docs/images/setup-launcher.png)

![The ALM4Dataverse setup wizard embedded under the ALM4Dataverse Setup and Dashboard header](./docs/images/setup-wizard-in-ppbt.png)

![GitHub setup preview showing the reviewed changes](./docs/images/setup-preview-github.png)

![Azure DevOps setup preview showing the reviewed changes](./docs/images/setup-preview-azure-devops.png)

![The GitHub confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-github.png)

![The Azure DevOps confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-azure-devops.png)

![Setup results distinguish completed, pending and unconfirmed actions](./docs/images/setup-results-stopped.png)

![XrmToolBox launcher with a demo repository selected](./docs/images/xrmtoolbox-launcher.png)

![The real ALM4Dataverse setup wizard embedded in XrmToolBox](./docs/images/xrmtoolbox-wizard.png)

![Saved XrmToolBox setups](./docs/images/xrmtoolbox-saved-targets.png)

## Support and license

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

This repository is licensed under the MIT License. See [LICENSE](./LICENSE).

## Development and maintenance

Contributor instructions, build and test commands, architecture and release guidance are in
[Development and maintenance](./docs/development.md).
