# Development and maintenance

This guide covers building, testing, packaging and maintaining the Power Platform ToolBox and
XrmToolBox plugins. For user instructions and setup safety information, see the
[Power Platform ToolBox tool README](../pptb/setup/README.md) or the
[XrmToolBox tool README](../xrmtoolbox/setup/Alm4Dataverse.XrmToolBox/README.md).

## Repository layout

- `pptb/setup/` — Power Platform ToolBox plugin, React UI and .NET setup worker.
- `xrmtoolbox/setup/` — XrmToolBox plugin, WebView2 host, worker client and NuGet packaging.
- `shared/` — C# contracts, validation and saved-target helpers shared by both hosts.
- `contracts/` — launcher handshake and web-message schemas.
- `docs/` — integration, release and maintenance documentation.

The plugin hosts the released ALM4Dataverse setup wizard; it does not reimplement that wizard.
The [launcher integration guide](./launcher-integration.md) describes the upstream contract and
behavior required by the worker.

## Requirements and checks

Use Node.js 22 or later, npm 11 or later and the .NET 10 SDK. Building the XrmToolBox plugin also
requires Windows with the .NET Framework 4.8 targeting pack.

From the repository root:

```bash
npm install
npm run check
npm run validate
```

`npm run check` runs the plugin's type checks, tests, build and package verification. The validator
checks the package in offline mode. CI also runs `npm audit --audit-level=high`.

Build and package the native worker with:

```bash
dotnet build pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj -c Release
npm run --workspace @alm4dataverse/powerplatformtoolbox-setup pack:worker
```

## Shared core and XrmToolBox plugin

The worker and XrmToolBox plugin share `shared/Alm4Dataverse.Toolbox.Core`. Run its tests with:

```bash
dotnet test shared/Alm4Dataverse.Toolbox.Core.Tests/Alm4Dataverse.Toolbox.Core.Tests.csproj -c Release
```

Build the XrmToolBox plugin and NuGet package on Windows:

```powershell
npm run test:xrmtoolbox-shim
pwsh -File xrmtoolbox/setup/build.ps1
```

The script builds the shared React UI, copies it into the plugin, builds the .NET Framework 4.8
plugin and creates `artifacts/xrmtoolbox/Alm4Dataverse.XrmToolBox.<version>.nupkg`. The plugin
version is read from `pptb/setup/package.json`, so both hosts share the release version.

The XrmToolBox end-to-end harness builds a local private NuGet feed and an XrmToolBox custom
repository, installs the plugin through the real XrmToolBox Tool Library code, launches an isolated
XrmToolBox and drives the WebView2 UI over CDP. It verifies repository listing, setup start/display,
stop and saved-target persistence across restart. Use live mode with the current GitHub sign-in, or
mock mode for deterministic CI:

```powershell
pwsh -File scripts/test-xrmtoolbox-e2e.ps1
pwsh -File scripts/test-xrmtoolbox-e2e.ps1 -Mode mock
```

## Local UI development

The local development host supplies a minimal ToolBox API and starts the real .NET worker. It is
useful for UI work, but does not test ToolBox Desktop permissions, native-worker consent or
packaging.

```bash
npm run dev:mock --workspace @alm4dataverse/powerplatformtoolbox-setup
```

The host serves the tool at `http://127.0.0.1:5173`, defaults its working folder to
`.alm4dataverse-dev` at the repository root and uses the pinned ALM4Dataverse setup script.
To test local upstream changes, set `ALM4D_LOCAL_SETUP_DIRECTORY` to an ALM4Dataverse checkout.
The host enables that development-only source override; packaged ToolBox builds accept released
scripts only. `ALM4D_WORKING_DIR` and `ALM4D_WORKER_DLL` can override the default working folder
and worker path.

For browser integration tests, set `VITE_PPTB_MOCK=1` to load the mock ToolBox host. The Vite
worker bridge uses `DOTNET_HOST_PATH` when set and otherwise starts `dotnet`.

To test inside ToolBox Desktop:

1. Enable **Settings > Show Debug Menu**.
2. Build the plugin with `npm run build --workspace @alm4dataverse/powerplatformtoolbox-setup`.
3. Use **Debug > Load Local Tool** and select `pptb/setup`.
4. Publish the worker to NuGet, or use a ToolBox developer build configured with
   `PPTB_DEVELOPER_BUILD=1` and `PPTB_DOTNET_LOCAL_NUGET_FEED` pointing at the `local-nuget-feed`
   folder produced by `pack:worker`.

ToolBox's worker API passes notification callbacks but does not expose a field for forwarding the
host's environment. The worker restores `PATH` and `HOME` before hosting setup: on Windows it
combines the Machine and User `PATH` registry values; on Linux it reads `PATH` from its direct
parent's environment through `/proc/<pid>/environ`. On Linux, process-time environment changes
made after ToolBox starts may not be reflected. If the worker cannot read the configured source,
it reports the problem rather than guessing a shell or standard tool locations.

## Runtime and release contract

The worker embeds one ALM4Dataverse release from `pptb/setup/pinned-release.json`: the tag, version
and the expected SHA-256 for both provider setup scripts. It downloads only that release, verifies
the script against the embedded digest, and passes the same tag as `ALM4DataverseRef` plus the
matching shared workflow selection. The version list is limited to the pinned release; there is no
`latest` lookup, no custom shared source and no way to select another version. The pin moves only
when a new tool release is published.

The plugin and worker are published separately: the worker is published to NuGet first, then the
`@alm4dataverse/powerplatformtoolbox-setup` package is published to npm. Tag pushes run the release
workflow. The `Sync ALM4Dataverse release` workflow checks for a newer stable ALM4Dataverse release,
updates the pin and SHA-256 values, sets the matching tool version, and starts the release workflow.
See [Releasing](./releasing.md) for version preparation, trusted publishing, screenshot maintenance
and marketplace submission requirements.

## Custom worker package source

By default the XrmToolBox plugin downloads `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` from
nuget.org. The XrmToolBox **Settings** button for the tool lets you set a different NuGet v3 service
index or a local folder feed. The environment variable `ALM4D_WORKER_NUGET_SOURCE` also overrides the
source for CI or enterprise deployments. The source is used only to resolve and download the worker
package; the worker still verifies the ALM4Dataverse setup script against the digest embedded in that
worker.

## Screenshot and documentation maintenance

Screenshots are user documentation. When the UI or safety flow changes, refresh the permission,
launcher, embedded wizard, preview, Apply confirmation and results screenshots in the same change.
Use fictional example data; never capture personal repository lists, account identifiers, tenant
details or secret values. Keep the root, Power Platform ToolBox and XrmToolBox READMEs user-focused
and link here for maintainer and contributor instructions. Follow the
[user documentation style](../AGENTS.md#user-documentation-style) when updating READMEs, landing
page copy and package/release documentation.

## Security reports

Report suspected vulnerabilities privately according to the repository
[security policy](../SECURITY.md).
