# Sideload in Power Platform ToolBox

**ALM4Dataverse Setup and Dashboard** is available now from the
[XrmToolBox Tool Library](https://www.xrmtoolbox.com/plugins/Alm4Dataverse.XrmToolBox/).

The Power Platform ToolBox Desktop version is **coming soon**. It has been submitted to the
Power Platform ToolBox marketplace and is waiting for approval. Until it is approved, you can
sideload the published tool into Power Platform ToolBox Desktop.

## Before you start

- Power Platform ToolBox Desktop 1.2.8 or later on Windows or Linux. macOS is not supported.
- Node.js with npm or pnpm available on your `PATH`. The ToolBox debug installer uses pnpm when
  it is installed and otherwise uses npm.
- .NET 10 runtime or later.
- Network access to GitHub or Azure DevOps, Microsoft sign-in, Dataverse services and npm.

You need permission to configure the target repository or project, Microsoft Entra app
registrations and Dataverse environments. A development Dataverse environment and, ideally, a
first non-production deployment environment are recommended.

## Sideload the tool

1. Open Power Platform ToolBox Desktop.
2. Open **Settings**, turn on **Show Debug Menu**, and choose **Save**.
3. Choose **Debug** in the sidebar.
4. Under **Registry Install**, enter `@alm4dataverse/powerplatformtoolbox-setup` in
   **Package Name**.
5. Choose **Install Package** and wait for the notification that the tool is installed.
6. Open **Installed Tools** and choose **ALM4Dataverse Setup and Dashboard**.

The tool version matches the ALM4Dataverse release it runs. The setup wizard and project
dashboard work the same way as in XrmToolBox. When you no longer need to install debug
packages, turn off **Show Debug Menu** in **Settings**.

## When approval completes

The Power Platform ToolBox marketplace listing is waiting for approval. Once it is approved,
install and update **ALM4Dataverse Setup and Dashboard** from the ToolBox marketplace instead
of sideloading it.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| **Install Package** fails with a missing package manager error | Install Node.js with npm or pnpm, make it available on your `PATH`, then restart Power Platform ToolBox Desktop. |
| The tool does not appear in **Installed Tools** | Confirm the package name is exactly `@alm4dataverse/powerplatformtoolbox-setup` and includes the scope. Check network or proxy access to npm, then try again. |
| The tool does not start or reports a missing component | Install the .NET 10 runtime or later, update to the latest published tool version and restart Power Platform ToolBox Desktop. |

Report bugs and feature requests in the
[tool repository issues](https://github.com/ALM4Dataverse/ALM4Dataverse-ToolboxPlugins/issues).
