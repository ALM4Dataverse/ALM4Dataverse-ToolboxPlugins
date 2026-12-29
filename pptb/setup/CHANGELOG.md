# Changelog

All notable public changes are recorded here. The project follows
[Semantic Versioning](https://semver.org/).

## 1.59.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.59.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.58.2

- Pin the setup script and shared workflow to the ALM4Dataverse 1.58.2 release, with both provider
  SHA-256 values embedded in the worker.

## 1.58.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.58.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.58.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.58.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.57.2

- Add **Create shared repository** and **Update shared repository** setup targets for the shared
  ALM4Dataverse repository workflow without an application repository.
- Keep the setup target icons full size when all five targets share a row.
- Continue to use the ALM4Dataverse 1.57.1 setup script and shared workflow.

## 1.57.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.57.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.57.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.57.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.53.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.53.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.53.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.53.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.49.2

- Pin the setup script and shared workflow to the ALM4Dataverse 1.49.2 release, with both provider
  SHA-256 values embedded in the worker.

## 1.49.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.49.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.48.2

- Pin the setup script and shared workflow to the ALM4Dataverse 1.48.2 release, with both provider
  SHA-256 values embedded in the worker.

## 1.48.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.48.1 release, with both provider
  SHA-256 values embedded in the worker.
- Note that the Power Platform ToolBox marketplace listing is waiting for approval and link to
  instructions for sideloading the published tool in the meantime.

## 1.44.1

- Explain what ALM4Dataverse is in the marketplace description and user-facing documentation.
- Refresh the Power Platform ToolBox icon from the ALM4Dataverse icon for consistent centring and padding.

## 1.44.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.44.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.40.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.40.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.40.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.40.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.37.1

- Pin the setup script and shared workflow to the ALM4Dataverse 1.37.1 release, with both provider
  SHA-256 values embedded in the worker.

## 1.35.1

- Expose the README to Power Platform ToolBox local and npm installs by publishing the top-level
  `readme` URL alongside the documented `configurations.readmeUrl`.

## 1.35.0

- Pin the setup script and shared workflow to the ALM4Dataverse 1.35.0 release, with both provider
  SHA-256 values embedded in the worker.

## 1.34.3

- Pin the setup script and shared workflow to the ALM4Dataverse 1.34.3 release, with both provider
  SHA-256 values embedded in the worker.
- Show the pinned ALM4Dataverse version with an information button; setup no longer follows latest
  or stable and has no version selector.
- Remove custom ALM4Dataverse source repository selection and Azure Repos ref browsing.
- Follow Power Platform ToolBox and XrmToolBox theme changes without a reload and remove the in-tool
  theme toggle.
- Add a vector SVG icon, remove the unused logo, list network endpoints and refresh the marketplace
  documentation.
- Automate tool releases from new stable ALM4Dataverse releases.

## 1.5.2

- Keep saved setup cards from launching on stray activation; use the explicit Setup button.
- Use host-aware wording in the shared launcher and worker permission copy.
- Share launcher contracts, validation and saved-target logic with the XrmToolBox companion.

## 1.5.1

- Align the marketplace branding with the ALM Setup and Dashboard name.
- Expand the setup safety, Preview/Apply and rollback guidance.

## 1.5.0

- Show startup checks before the main screen and clarify the temporary tool downloads started by Continue.
- Show the latest setup progress output beside the spinner and keep detailed output collapsed by default.

## 1.4.0

- Pass the selected new-repository mode into setup and remember created repositories immediately.
- Require an existing folder or repository before opening the project dashboard.
- Let users switch GitHub or Azure DevOps accounts before setup and keep the selected Azure account for setup.
- Allow users to select a custom ALM4Dataverse shared repository.

## 1.1.0

- Add new and existing repository targets and let users select the shared source repository and ref.
- Make setup previews optional and improve failure diagnostics with captured worker output.
- Show only unmet prerequisites and remove redundant setup options and status text.
- Restore the configured Git Credential Manager store in the isolated setup worker environment.

## 1.0.4

- Add a dashboard action beside setup for saved and new project targets.
- Run the upstream ALM4Dataverse dashboard in the embedded ToolBox host.
- Prevent overlapping native worker sessions during startup.
- Bundle PowerShell Gallery Archive and PackageManagement modules so `Expand-Archive` works without a separate PowerShell 7 installation.
- Restore the Windows PowerShell environment, including `PATH`, `PATHEXT`, and the architecture values used by setup scripts.
- Omit setup-managed tools from the manual prerequisite warnings.

- Select ALM4Dataverse shared repositories and versions per project, with prereleases hidden by default.
- Delegate prerequisite checks to the selected ALM4Dataverse setup release.
- Restore the setup worker's inherited process environment after launching setup.

## 1.0.2

- Resolve tool folders from the Windows user/machine environment and the Unix login shell instead of relying only on a hardcoded list.

## 1.0.1

- Update the marketplace display name and add a named maintainer contact.
- Raise the minimum ToolBox API to 1.2.8 for native workers and colour icon support.
- Target the .NET 10 LTS runtime for the setup worker.
- Keep PowerShell host output off the worker's JSON-RPC stdout channel.
- Patch the transitive MessagePack dependency to a non-vulnerable release.
- Bundle the UI as a single IIFE script and verify the published HTML shape before release.
- Document the AI assistance disclosure, network endpoints and support route.
- Refresh the marketplace review-readiness guidance.

## 1.0.0

- Publish the ALM4Dataverse Setup tool for Power Platform ToolBox Desktop.
- Host the real ALM4Dataverse setup wizard with the bundled PowerShell SDK, so a separate
  PowerShell 7 installation is not required.
- Remember local folders and GitHub or Azure DevOps repositories, including favourites and
  one-click launches.
- Browse existing remote repositories after provider sign-in and launch setup without a local
  checkout.
- Detect provider sign-in state, support browser sign-in-only runs and report repository lists to
  the tool.
- Verify downloaded setup scripts against the GitHub release SHA-256 digest.
- Check provider prerequisites before showing setup warnings.
