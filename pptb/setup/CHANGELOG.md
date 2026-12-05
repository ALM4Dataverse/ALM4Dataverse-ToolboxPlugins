# Changelog

All notable public changes are recorded here. The project follows
[Semantic Versioning](https://semver.org/).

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
