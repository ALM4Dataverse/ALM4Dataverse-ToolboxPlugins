# ALM4Dataverse ToolBox plugins

Official tools that bring [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) into
[Power Platform ToolBox](https://www.powerplatformtoolbox.com/). A future XrmToolBox companion can
live in the same repository.

## Tools

| Tool | Host | Status | Purpose |
| --- | --- | --- | --- |
| [ALM4Dataverse Setup and Dashboard](./pptb/setup/README.md) | Power Platform ToolBox Desktop | 1.0.1 | Set up ALM4Dataverse or open its project dashboard inside ToolBox |

![Power Platform ToolBox launcher with new repository selected and dashboard disabled until a target exists](./docs/images/setup-launcher.png)

![ALM4Dataverse project dashboard preview](./docs/images/project-dashboard-preview.png)

## Repository layout

```
contracts/                 Launcher handshake and web-message schemas (shared by launchers)
docs/                      Integration and implementation guides
pptb/setup/                The Power Platform ToolBox tool and its .NET setup worker
xrmtoolbox/                Planned XrmToolBox companion
```

## The launcher contract

The tool does not reimplement the setup wizard. It starts the released ALM4Dataverse setup script
and embeds the wizard that setup hosts on the loopback interface. Two small contracts make that
safe and seamless:

- [`contracts/setup-host.schema.json`](./contracts/setup-host.schema.json) — a handshake file that
  setup writes into the working folder, so a launcher can attach without copying a tokenized URL.
- [`contracts/web-message.schema.json`](./contracts/web-message.schema.json) — `postMessage` messages
  for external links, state, completion, heartbeats and theme.

See [Launcher integration](./docs/launcher-integration.md) for the upstream changes, acceptance
criteria and reference snippets.

## Build and test

Requirements: Node.js 22 or later, npm 11 or later, and the .NET 10 SDK for the worker.

```bash
npm install
npm run check
```

`npm run check` type-checks, tests, builds and verifies the package, then runs the Power Platform
ToolBox validator in offline mode. CI also runs `npm audit --audit-level=high`.

The worker:

```bash
dotnet build pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj -c Release
npm run --workspace @alm4dataverse/powerplatformtoolbox-setup pack:worker
```

## Release

The versioned tool is published to npm and its native worker to nuget.org. Tag pushes run the
release workflow, which validates matching versions, publishes the worker first, waits for NuGet to
index it, then publishes the tool with provenance and attaches both artifacts to the GitHub release.

See [Releasing](./docs/releasing.md) for the required npm/NuGet tokens, versioning commands and
marketplace submission steps. Changes are recorded in the
[tool changelog](./pptb/setup/CHANGELOG.md).

The tool resolves and verifies the latest ALM4Dataverse release at runtime. To run the tool UI
without installing ToolBox Desktop:

```bash
npm run dev:mock --workspace @alm4dataverse/powerplatformtoolbox-setup
```

The development host runs the real worker, which downloads and verifies the latest release's
`setup-github.ps1` or `setup-azdo.ps1`, and serves the tool at `http://127.0.0.1:5173`. Set
`ALM4D_LOCAL_SETUP_DIRECTORY` to a checked-out ALM4Dataverse repository to test local setup changes
instead. The development host is not a substitute for testing ToolBox Desktop consent, packaging or
permissions. See the [tool README](./pptb/setup/README.md) for overrides and details.

## Status

- The Power Platform ToolBox tool is at 1.0.1 with a tested worker, UI, CI and tag-based release.
- The launcher contract is defined here and implemented by ALM4Dataverse releases; see
  [Launcher integration](./docs/launcher-integration.md).
- The worker supports a development-only local setup source for testing. Production runs still
  resolve, download and verify a release.
- The XrmToolBox companion is planned. It can reuse the same handshake and message contract.

## Security

Report suspected vulnerabilities privately as described in [SECURITY.md](./SECURITY.md).

## License

MIT. See [LICENSE](./LICENSE).
