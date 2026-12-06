# Alm4Dataverse.PowerPlatformToolBox.SetupWorker

Native .NET worker for the **ALM4Dataverse Setup** Power Platform ToolBox tool.

It is a NuGet .NET tool launched by Power Platform ToolBox over the documented
`jsonrpc-stdio-v1` worker protocol. It:

1. lists ALM4Dataverse GitHub releases and resolves the selected release and its published SHA-256 asset digest;
2. downloads and verifies `setup-github.ps1` or `setup-azdo.ps1` into a working folder;
3. hosts PowerShell in-process with the bundled PowerShell SDK, using `-NoBrowser`, and captures the
   loopback wizard URL;
4. keeps the hosted setup alive for the tool session, with token-redacted logging;
5. reports progress, status, the handshake and launcher operation results.

It is not a general command runner. It only accepts a provider, a working folder, a repository
target and the setup options documented in the tool manifest.

For local development, `setup/start` also accepts `setupScriptPath`. That path must be an existing
`.ps1` file and local sources are rejected unless the worker process has
`ALM4D_ALLOW_LOCAL_SETUP=1`. The development host sets it; production ToolBox does not.

Power Platform ToolBox gives native workers a fixed, minimal environment. The worker rebuilds a
standard `PATH` and `HOME`/`USERPROFILE` before hosting setup so `git`, `gh` and `az` resolve
normally without inheriting the host shell. On Windows it also restores `PATHEXT` so PowerShell
can resolve Windows executables from `PATH`, and supplies the standard `OS` and
`PROCESSOR_ARCHITECTURE` values used by setup scripts. If configured, it also restores
`GCM_CREDENTIAL_STORE` so Git Credential Manager can use the host's selected credential backend
without forwarding the rest of the host environment.

## Requirements

- .NET 10 runtime or later.
- Git.
- Network access to GitHub.

The worker package includes the PowerShell SDK, its runtime assets, and the PowerShell Archive and
PackageManagement modules, so `pwsh` does not need to be installed. The hosted runspace searches the
bundled SDK and worker module homes, plus the current user's PowerShell module home for modules
installed by setup scripts. The package is about 25 MB compressed because it carries both Windows and
Unix runtime assets.

On Windows, the worker uses process-scoped `Bypass` when running a setup script whose release digest
has been verified. This does not change machine or user execution policy, and Group Policy remains
effective.

## Protocol

Framed JSON-RPC over stdin/stdout (`Content-Length` headers, UTF-8). Methods:

| Method | Purpose |
| --- | --- |
| `platform/initialize` | Handshake required by Power Platform ToolBox |
| `shared-source/list-refs` | List GitHub releases or Azure Repos branches and tags for the selected shared source |
| `release/resolve` | Resolve the latest or a pinned ALM4Dataverse release and asset digest |
| `repositories/list` | Run setup's headless `ListRepositories` launcher operation and return the result |
| `setup/check-prerequisites` | Run the selected release's `CheckPrerequisites` operation and return its structured requirements |
| `setup/start` | Download, verify, and start setup; returns the wizard URL. Supports full setup, sign-in-only mode and remote repository targets. Development-only `setupScriptPath` skips the download. |
| `setup/status` | Report hosted setup state, URL, log errors, launcher result and the handshake |
| `setup/stop` | Stop setup and its hosted runspace |

Progress notifications use `setup/progress` with `{ stage, message }`.

## Build and pack

```bash
dotnet build -c Release
dotnet pack -c Release -o ../../../../local-nuget-feed -p:RestoreLockedMode=true
```

The package is `Alm4Dataverse.PowerPlatformToolBox.SetupWorker` and the command is
`alm4d-setup-worker`.

## Security

The worker is native code running as the current user. Power Platform ToolBox requires explicit
consent. It verifies the setup script against the GitHub release digest before executing it, uses an
argument list rather than a command string, rejects option-injection attempts, and redacts loopback
tokens from its log. See the tool README for the full security model.
