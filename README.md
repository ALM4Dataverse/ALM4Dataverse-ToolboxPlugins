# ALM4Dataverse Setup and Dashboard

Set up [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) projects and open their
project dashboard inside [Power Platform ToolBox](https://www.powerplatformtoolbox.com/) or
XrmToolBox.

Read the versioned documentation at [alm4dataverse.github.io/alm4dataverse-toolbox](https://alm4dataverse.github.io/alm4dataverse-toolbox/).

## Install

- **Power Platform ToolBox Desktop:** install **ALM4Dataverse Setup and Dashboard** from the
  ToolBox marketplace.
- **XrmToolBox (Windows):** install **ALM4Dataverse Setup and Dashboard** from the XrmToolBox
  Tool Library. You can open the tool without connecting to Dataverse first.

Both apps use the same setup wizard. Your saved targets are kept between sessions.

## Review changes before applying

Setup shows the planned changes in **Preview** before anything is applied. You must review the
preview before applying, and the review is cleared if the target or setup scope changes.

The confirmation repeats the repository or project, tenant, affected Dataverse environments and
planned actions. Secret values are never displayed.

Some choices take effect after their own confirmation, before the final Preview. The results show
what completed, failed, was skipped or could not be confirmed. A failed or stopped setup can leave
changes in place. Setup does not automatically roll them back, so check what changed and restore
from backups or your provider if needed.

When setup needs to rewrite or reset the shared ALM4Dataverse workflow repository, it offers an
optional backup branch first. The backup does not include your application repository or provider
resources.

## Screenshots

![Permission notice shown before setup starts](./docs/images/worker-permission.png)

![ALM4Dataverse Setup and Dashboard main page](./docs/images/setup-launcher.png)

![The setup wizard embedded in Power Platform ToolBox](./docs/images/setup-wizard-in-ppbt.png)

![GitHub setup preview showing the reviewed changes](./docs/images/setup-preview-github.png)

![Azure DevOps setup preview showing the reviewed changes](./docs/images/setup-preview-azure-devops.png)

![The GitHub confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-github.png)

![The Azure DevOps confirmation repeats the reviewed actions and recovery warnings](./docs/images/setup-apply-azure-devops.png)

![Setup results show completed, pending and unconfirmed actions](./docs/images/setup-results-stopped.png)

![XrmToolBox launcher with a demo repository selected](./docs/images/xrmtoolbox-launcher.png)

![The setup wizard embedded in XrmToolBox](./docs/images/xrmtoolbox-wizard.png)

![Saved XrmToolBox setups](./docs/images/xrmtoolbox-saved-targets.png)

## Support and license

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
Security reports should follow the
[security policy](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/blob/main/SECURITY.md).

This repository is licensed under the MIT License. See [LICENSE](./LICENSE).
