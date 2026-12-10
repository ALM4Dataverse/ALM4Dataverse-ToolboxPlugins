# Development and maintenance

This guide covers building, testing, packaging and maintaining the Power Platform ToolBox plugin.
For user instructions and setup safety information, see the
[tool README](../pptb/setup/README.md).

## Repository layout

- `pptb/setup/` — ToolBox plugin, React UI and .NET setup worker.
- `contracts/` — launcher handshake and web-message schemas.
- `docs/` — integration, release and maintenance documentation.
- `xrmtoolbox/` — reserved for a future companion tool.

The plugin hosts the released ALM4Dataverse setup wizard; it does not reimplement that wizard.
The [launcher integration guide](./launcher-integration.md) describes the upstream contract and
behavior required by the worker.

## Requirements and checks

Use Node.js 22 or later, npm 11 or later and the .NET 10 SDK.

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

## Local UI development

The local development host supplies a minimal ToolBox API and starts the real .NET worker. It is
useful for UI work, but does not test ToolBox Desktop permissions, native-worker consent or
packaging.

```bash
npm run dev:mock --workspace @alm4dataverse/powerplatformtoolbox-setup
```

The host serves the tool at `http://127.0.0.1:5173`, defaults its working folder to
`.alm4dataverse-dev` at the repository root and resolves a released ALM4Dataverse setup script.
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

The worker resolves ALM4Dataverse releases at runtime and verifies the downloaded setup script
against the GitHub-published SHA-256 digest. It does not pin the launcher to a single upstream
release. `ReleaseResolver` enforces **1.34.0 or later**; both GitHub Actions and Azure DevOps setup
scripts must continue to meet this minimum safety bar.

The plugin and worker are published separately: the worker is published to NuGet first, then the
`@alm4dataverse/powerplatformtoolbox-setup` package is published to npm. Tag pushes run the release
workflow. See [Releasing](./releasing.md) for version preparation, trusted publishing, screenshot
maintenance and marketplace submission requirements.

## Screenshot and documentation maintenance

Screenshots are user documentation. When the UI or safety flow changes, refresh the permission,
launcher, embedded wizard, preview, Apply confirmation and results screenshots in the same change.
Use fictional example data; never capture personal repository lists, account identifiers, tenant
details or secret values. The marketplace README should remain user-focused and link here for
maintainer and contributor instructions.

## Security reports

Report suspected vulnerabilities privately according to the repository
[security policy](../SECURITY.md).
