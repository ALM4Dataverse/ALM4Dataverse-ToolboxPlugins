# ALM Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard inside [Power Platform ToolBox](https://www.powerplatformtoolbox.com/).

Install **ALM Setup and Dashboard**, published by ALM4Dataverse, from the ToolBox marketplace. For
installation details, requirements and troubleshooting, see the
[user guide](./pptb/setup/README.md).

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

![ALM Setup and Dashboard main page with a new repository target selected](./docs/images/setup-launcher.png)

![The ALM4Dataverse setup wizard embedded under the ALM Setup and Dashboard header](./docs/images/setup-wizard-in-ppbt.png)

![GitHub setup preview showing the reviewed changes](./docs/images/setup-preview-github.png)

![Azure DevOps setup preview showing the reviewed changes](./docs/images/setup-preview-azure-devops.png)

![The GitHub confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-github.png)

![The Azure DevOps confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-azure-devops.png)

![Setup results distinguish completed, pending and unconfirmed actions](./docs/images/setup-results-stopped.png)

## Support and license

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

This repository is licensed under the MIT License. See [LICENSE](./LICENSE).

## Development and maintenance

Contributor instructions, build and test commands, architecture and release guidance are in
[Development and maintenance](./docs/development.md).
