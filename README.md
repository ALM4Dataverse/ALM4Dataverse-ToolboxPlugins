# ALM4Dataverse ToolBox plugins

Official tools that bring [ALM4Dataverse](https://github.com/ALM4Dataverse/ALM4Dataverse) into
[Power Platform ToolBox](https://www.powerplatformtoolbox.com/). A future XrmToolBox companion can
live in the same repository.

## Tools

| Tool | Host | Status | Purpose |
| --- | --- | --- | --- |
| [ALM4Dataverse Setup](./pptb/setup/README.md) | Power Platform ToolBox Desktop | Preview | Start ALM4Dataverse setup and work through the real guided wizard inside ToolBox |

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

Requirements: Node.js 20 or later, npm 10 or later, and the .NET 8 SDK for the worker.

```bash
npm install
npm run build
npm test
```

The worker:

```bash
dotnet build pptb/setup/worker/Alm4Dataverse.SetupWorker/Alm4Dataverse.SetupWorker.csproj -c Release
npm run --workspace @alm4dataverse/setup pack:worker
```

The upstream contract changes are developed in the `external/ALM4Dataverse` submodule on
`feature/toolbox-launcher-contract`. To run the tool UI against that checked-out setup script
without installing ToolBox Desktop:

```bash
npm run dev:mock --workspace @alm4dataverse/setup
```

The development host runs the real worker and the submodule's `setup-github.ps1` or
`setup-azdo.ps1`, and serves the tool at `http://127.0.0.1:5173`. It is not a substitute for testing
ToolBox Desktop consent, packaging or permissions. See the [tool README](./pptb/setup/README.md) for
overrides and details.

## Status

- The Power Platform ToolBox tool is a scaffold with a working worker, UI, tests and packaging.
- The launcher contract is defined here and implemented in the `external/ALM4Dataverse` submodule;
  see [Launcher integration](./docs/launcher-integration.md).
- The worker supports a development-only local setup source for testing. Production runs still
  resolve, download and verify a release.
- The XrmToolBox companion is planned. It can reuse the same handshake and message contract.

## License

MIT. See [LICENSE](./LICENSE).
