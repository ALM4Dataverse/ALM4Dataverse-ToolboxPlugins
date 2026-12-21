# Launcher integration for ALM4Dataverse setup

This document describes the small contract the ALM4Dataverse setup host and a launcher need so the
launcher can start setup, attach to the wizard and keep external links working. The Power Platform
ToolBox tool in this repository is the first consumer; the XrmToolBox companion reuses the same
contract and worker.

The machine-readable definitions are in:

- [`contracts/setup-host.schema.json`](../contracts/setup-host.schema.json)
- [`contracts/setup-launcher-result.schema.json`](../contracts/setup-launcher-result.schema.json)
- [`contracts/web-message.schema.json`](../contracts/web-message.schema.json)

## Why the contract exists

PPTB tools run as sandboxed web apps. They can run a native .NET worker, but they cannot start a
shell interpreter through the Terminal API. The worker hosts the released setup script, which
serves the real wizard on `http://127.0.0.1:<port>/?token=…`. Two gaps remain:

1. **Discovery.** The launcher needs the tokenized URL without asking the user to copy it. Setup
   chooses a free port, so a fixed port cannot be assumed.
2. **Links.** PPTB Desktop denies `window.open` and all new-window requests from tools. The wizard's
   help, sign-in, repository and next-step links are `target="_blank"`, so they silently do nothing
   inside an embedded wizard.

The handshake file solves discovery. The `postMessage` bridge solves links and gives the launcher
state, completion and theme information.

I verified the core assumption against setup 1.26.1: the wizard renders correctly in an iframe when
the parent CSP contains `frame-src http://127.0.0.1:*`. `frame-src http://127.0.0.1` without the
port wildcard is **not** sufficient because setup uses a non-default port.

## Versioned prerequisite report

The setup worker calls `setup/check-prerequisites` before launching the wizard. It downloads the
pinned release, asks that release to run its headless `CheckPrerequisites` operation, and returns
the provider-specific prerequisite list with the setup version and release tag. Each entry contains
an id, display name, command, `present` flag and `setupWillInstall` flag.

The operation only checks command availability; it does not install prerequisites. The launch
screen presents the report as informational and leaves enforcement or automatic installation to
the pinned setup release. The worker uses the same embedded release for the report and the wizard.
Older setup releases that do not support this operation show an explicit reporting error, but do not
prevent setup from starting.

## Pinned release and review behavior

The worker embeds one ALM4Dataverse release and its expected SHA-256 values. The launcher must run
only that release and must not resolve `latest` or accept a caller-supplied version. A version list
may be shown only when it contains the pinned release. The pin moves only with a new tool release.
The launch screen shows the pinned version, with an explanation below the list that a different
ALM4Dataverse release requires the matching tool version.

The embedded wizard must require a successful Preview before applying deferred changes. A change
to the repository or project, tenant, environments or setup scope invalidates the preview and
requires the user to review again. The Apply confirmation must repeat the reviewed action plan and
identify the repository or project, tenant, affected Dataverse environments and number of actions.
Secret values must remain hidden.

Not every operation is deferred to Apply. Operations performed while the user is choosing setup
options require their own point-of-action confirmation and must appear in the final results as
already completed. Results must also distinguish completed actions, failures, actions not run and
outcomes that could not be confirmed, including when setup is stopped.

An optional backup is appropriate only before a rewrite or reset of history in the shared
ALM4Dataverse workflow repository. The Apply confirmation must warn that setup can leave partial
changes if it fails or is stopped and that users are responsible for checking backups and arranging
rollback.

## Upstream changes

All paths are in the ALM4Dataverse repository.

### 1. Expose the loopback port

Add `[int]$Port = 0` to the parameter block of:

- `setup-github.ps1`
- `setup-azdo.ps1`

The nested `setup/setup-*.ps1` files are loaders, so only the two entrypoints need the parameter.
Pass it to the web host initializer, which already supports a port internally:

```powershell
Initialize-SetupWebHost ... -Port $Port
```

Document it in `docs/config/pipelines.md#setup-script-parameters` as "Optional fixed loopback port;
zero chooses a free port. Useful for launchers and firewalls."

Why: the tool works with a random port and the wildcard CSP, but a fixed port makes support easier
and gives security reviewers a narrower option later.

### 2. Write the handshake file

In `setup/common/web-setup-host.ps1`, after the loopback listener starts, write:

```
<WorkingDirectory>/.alm4dataverse/setup-host.json
```

Use the schema. Key rules:

- Capture `startedAt` once when the host starts.
- Write the file atomically: write a temporary file in the same directory, apply user-only
  permissions, then `File.Move(temp, path, overwrite: true)`.
- Update `updatedAt` on state changes, throttled to at most once every 5 seconds. Terminal changes
  bypass the throttle.
- Touch `<WorkingDirectory>/.alm4dataverse/setup-host.heartbeat` from the `/api/state` handler, at
  most every 5 seconds. The handshake is not rewritten on every poll; the heartbeat is what lets a
  launcher distinguish an idle wizard from a crashed host.
- Set `browserAccess` from `Get-SetupBrowserAccessMode`: `Local`, `CloudShell` or `DevContainer`.
  Launchers must not embed the last two.
- On finish or cancel, set `finished`/`cancelled`, fill `result` or `error`, and clear `url` and
  `token`.
- On an unexpected stop, `Close-SetupWebHost` writes a terminal cancelled/error handshake and deletes
  the heartbeat. If the process is killed, the stale `updatedAt` and heartbeat let launchers ignore
  the file after 30 seconds.
- Never write a secret. The only credential in the file is the short-lived loopback token, which is
  cleared on exit.
- Add `.alm4dataverse/` to the application repository's `.gitignore` when setup creates or updates
  one. The handshake and the worker log must not be committed.

Reference implementation:

```powershell
function Write-SetupLauncherHandshake {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$WorkingDirectory,
        [Parameter(Mandatory)][string]$Provider,
        [Parameter(Mandatory)][string]$SetupVersion,
        [Parameter(Mandatory)][string]$SharedRef,
        [Parameter(Mandatory)][string]$BrowserAccess,
        [string]$Url = '',
        [int]$Port = 0,
        [string]$Token = '',
        [bool]$Finished = $false,
        [bool]$Cancelled = $false,
        [string]$ErrorMessage,
        $Result,
        [int]$HostProcessId = $PID
    )

    $stateDirectory = Join-Path $WorkingDirectory '.alm4dataverse'
    [System.IO.Directory]::CreateDirectory($stateDirectory) | Out-Null
    $path = Join-Path $stateDirectory 'setup-host.json'
    $temp = "$path.tmp"

    if (-not $script:SetupLauncherStartedAt) {
        $script:SetupLauncherStartedAt = [DateTimeOffset]::UtcNow
    }

    $payload = [ordered]@{
        schemaVersion         = 1
        product               = 'ALM4Dataverse'
        provider              = $Provider
        setupVersion          = $SetupVersion
        sharedRef             = $SharedRef
        browserAccess         = $BrowserAccess
        url                   = $Url
        token                 = $Token
        port                  = $Port
        pid                   = $HostProcessId
        workingDirectory      = (Resolve-Path -LiteralPath $WorkingDirectory).Path
        applicationRepository = $script:SetupLauncherRepository
        startedAt             = $script:SetupLauncherStartedAt.ToString('o')
        updatedAt             = [DateTimeOffset]::UtcNow.ToString('o')
        finished              = $Finished
        cancelled             = $Cancelled
        error                 = if ([string]::IsNullOrWhiteSpace($ErrorMessage)) { $null } else { $ErrorMessage }
        result                = if ($null -ne $Result) { $Result } else { $null }
    }

    $json = $payload | ConvertTo-Json -Depth 8
    [System.IO.File]::WriteAllText($temp, $json, [System.Text.UTF8Encoding]::new($false))

    if ($PSVersionTable.PSEdition -eq 'Desktop' -or $IsWindows) {
        $acl = New-Object System.Security.AccessControl.FileSecurity
        $acl.SetAccessRuleProtection($true, $false)
        $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
            [System.Security.Principal.WindowsIdentity]::GetCurrent().Name,
            'FullControl',
            'Allow')
        $acl.AddAccessRule($rule)
        Set-Acl -LiteralPath $temp -AclObject $acl
    }
    else {
        [System.IO.File]::SetUnixFileMode(
            $temp,
            [System.IO.UnixFileMode]::UserRead -bor [System.IO.UnixFileMode]::UserWrite)
    }

    # Readers must open the handshake with FileShare.ReadWrite | FileShare.Delete so this
    # replace can succeed while a launcher is polling. Retry briefly if a reader holds it.
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
        try {
            if ($PSVersionTable.PSEdition -eq 'Desktop') {
                if (Test-Path -LiteralPath $path) {
                    [System.IO.File]::Replace($temp, $path, $null)
                }
                else {
                    [System.IO.File]::Move($temp, $path)
                }
            }
            else {
                [System.IO.File]::Move($temp, $path, $true)
            }
            return
        }
        catch {
            if ($attempt -eq 4) { throw }
            Start-Sleep -Milliseconds 50
        }
    }
}
```

The loopback server writes the heartbeat from its `/api/state` handler. It is a separate file so
frequent polls do not rewrite the handshake, apply permissions and replace the tokenized URL:

```csharp
File.WriteAllText(path + ".tmp", DateTimeOffset.UtcNow.ToString("o"));
if (File.Exists(path)) {
    File.Replace(path + ".tmp", path, null);
}
else {
    File.Move(path + ".tmp", path);
}
```

Call it with `-Url '' -Token ''` when the host stops. Clear the token even when the user cancels.

### 3. Let launchers stop setup

The setup host waits for browser actions in a managed blocking call. A launcher that hosts the script
in-process cannot interrupt that call with a runspace stop, because the call does not observe the
PowerShell stop flag. Expose a token-protected shutdown endpoint in the loopback server:

```csharp
if (string.Equals(path, "/api/shutdown", StringComparison.OrdinalIgnoreCase))
{
    if (method != "POST") { /* 405 */ }
    if (!IsAuthorized(GetProvidedToken(target, headers))) { /* 403 */ }
    WriteResponse(stream, 200, "OK", "application/json; charset=utf-8",
        Encoding.UTF8.GetBytes("{\"ok\":true}"));
    Stop();
    return;
}
```

`Stop()` sets `running = false` and signals the action wait, so `WaitForAction` returns `null` and setup
unwinds through its normal cancellation path. Launchers must send the token from the handshake URL:

```text
POST http://127.0.0.1:<port>/api/shutdown?token=<token>
```

This endpoint is local-only, bearer-token protected and additive. Killing the host process remains a
last resort for launchers that run setup as a child process.

### 4. Add the wizard bridge

In `setup/common/web-setup-assets.ps1`, add a small embedded script that only activates when the
wizard is embedded (`window.parent !== window`). Keep the standalone browser behavior unchanged.

Reference implementation:

```js
(function () {
  if (window.parent === window) {
    return;
  }

  var SOURCE = 'alm4dataverse-setup';
  var VERSION = 1;

  function post(type, payload) {
    var message = { source: SOURCE, version: VERSION, type: type };
    if (payload) {
      for (var key in payload) {
        message[key] = payload[key];
      }
    }
    window.parent.postMessage(message, '*');
  }

  function openExternal(url) {
    try {
      var parsed = new URL(url, window.location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return;
      }
      post('open-url', { url: parsed.toString() });
    } catch (error) {
      // Ignore malformed links.
    }
  }

  document.addEventListener('click', function (event) {
    var element = event.target instanceof Element ? event.target.closest('a[target="_blank"]') : null;
    if (!element) {
      return;
    }
    event.preventDefault();
    openExternal(element.href);
  }, true);

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || data.source !== 'pptb-alm4dataverse-setup' || data.version !== 1 || data.type !== 'theme') {
      return;
    }
    if (data.theme === 'light' || data.theme === 'dark') {
      applyTheme(data.theme);
    }
  });

  setInterval(function () {
    post('heartbeat', { at: new Date().toISOString() });
  }, 10000);

  // In render(), after the state is applied:
  // post('state', { state: {
  //   finished: !!state.finished,
  //   provider: state.app === 'Azure DevOps' ? 'azdo' : 'github',
  //   section: state.section || '',
  //   title: state.title || '',
  //   repository: state.repository || ''
  // }});

  // In the finish handler:
  // post('finished', { result: {
  //   repositoryUrl: result.repositoryUrl || null,
  //   provider: result.provider || null,
  //   applied: result.applied === true ? true : result.applied === false ? false : null,
  //   summary: result.summary || null
  // }});
})();
```

Notes:

- Post to `'*'` because the parent is a custom ToolBox scheme. The message contains only links and
  display state. The launcher must validate `event.source`, `event.origin`, `source`, `version`,
  `type` and the URL scheme.
- Do not remove the existing `target="_blank"` markup; the click interceptor handles it in embedded
  mode and leaves normal browser behavior alone.
- `copy` is sent for the wizard's device-code copy button. The launcher copies the text with its
  own clipboard API; the wizard also keeps an `allow="clipboard-write"` iframe permission and a
  selection fallback for older launchers.
- The theme listener is optional but makes the embedded wizard follow ToolBox's light/dark theme.

### 5. Update documentation and tests

- Add this contract to the ALM4Dataverse docs, for example `docs/setup/launcher-integration.md`, and
  link it from the automated setup guide.
- Document `-Port` in the setup parameter reference.
- Add Pester coverage for the handshake writer: create, heartbeat, repository updates, finish,
  cancel, token clearing, user-only permissions, and the `-NoLauncherHandshake` opt-out.
- Add a Pester assertion that the embedded JavaScript contains the bridge, plus a browser smoke test
  that loads the wizard in an iframe, sends a theme message, clicks a help link and asserts that the
  parent receives `open-url`.
- No screenshot changes are expected: the bridge is invisible and the `-Port` parameter has no UI.
- Mention the launcher contract in the release notes. This is additive; no breaking change and no
  upgrade-notes entry.

## Saved targets, remote repositories and launcher operations

The ToolBox tool keeps a small list of saved targets. A target is either a local folder or an
existing remote repository, always with its provider. Saved targets are stored in the tool's own
settings, not in the application repository, and can be favourited. Launching a saved target starts
setup immediately with the saved provider and target.

The launcher always uses the pinned ALM4Dataverse release. It does not read the shared source or ref
from an existing folder's `alm-config.psd1`, and it does not offer a custom repository or version
selector. The worker passes `-ALM4DataverseRef` set to the pinned release tag, plus the matching
`-SharedRepository` and `-SharedRepositoryRef` presets: the canonical GitHub repository at the
pinned tag for GitHub Actions, or the `ALM4Dataverse` Azure Repos repository on its `main` branch for
Azure DevOps. The release content still aligns the Azure Repos repository to the pinned ref through
the wizard's update strategy.

A remote target does not require a checkout. The worker creates a per-target workspace under the
current user's local application data for the setup script, handshake and log. Setup clones the
selected repository into its own temporary working tree.

Two setup entrypoints are used to support repository selection:

```text
-LauncherMode ListRepositories -LauncherResultPath <file>  # no prompts; cached sign-in only
-LauncherMode SignIn            -LauncherResultPath <file>  # browser sign-in; then exits
-LauncherMode SignIn -SwitchAccount -LauncherResultPath <file>     # GitHub account chooser
```

`ListRepositories` returns `signedIn`, the account and a repository catalog. GitHub entries contain
`owner/repository`; Azure DevOps entries contain the organization, project and repository. The
result file is separate from the browser handshake and never contains access tokens. The worker
exposes it through `repositories/list`. Azure DevOps repository listing accepts an optional
`PreferredUsername` so PPBT can keep the selected cached identity instead of falling back to the
first account in the MSAL cache. The full Azure DevOps setup launch carries that identity through
the `PreferredUsername` parameter and skips a second account prompt.

PPBT's **Switch account** action starts `SignIn` before the full setup launch. Azure DevOps presents
its cached-account chooser; GitHub uses `-SwitchAccount` to offer cached GitHub CLI accounts or
sign in with another account. GitHub selection updates the active GitHub CLI account.

For a full run, remote targets pass:

```text
# GitHub
-RepositoryFullName owner/repository

# Azure DevOps
-OrganizationName org -ProjectName project -RepositoryName repository
```

These are the existing apply/commit parameters extended to guided setup. Supplying them with
`-ApplyConfig`, `-Commit` or `-PreviewOnly` keeps the existing unattended behaviour.

For a new repository target, the launcher passes `-NewRepository`. This skips the new/existing
choice and the repository picker, while setup still asks for the provider-specific destination
details needed to create the repository. When the flag is omitted, standalone setup retains its
interactive choice.

For shared-repository-only targets, the launcher passes `-CreateSharedRepositoryOnly` or
`-SharedRepositoryOnly` without an application repository target or shared repository
preselection. These flags skip the new/existing choice and open the shared repository workflow
directly. The worker request fields are `createSharedRepositoryOnly` and `sharedRepositoryOnly`.

## Acceptance criteria

1. `setup-github.ps1 -NoBrowser -Port 17887` writes a valid
   `<working>/.alm4dataverse/setup-host.json` within 5 seconds of the server starting.
2. The same run writes `setup-host.heartbeat`; polling `/api/state` keeps it fresh, and exit removes
   it.
3. The handshake URL loads the wizard in an iframe when the parent CSP is
   `frame-src http://127.0.0.1:*`.
4. Finishing the wizard sets `finished`, fills `result`, and clears `url` and `token` within 5
   seconds.
5. Cancelling or stopping setup sets `cancelled` or `error` and clears the token.
6. A stale or corrupt handshake is ignored by the launcher; it never frames a non-loopback origin.
7. In embedded mode, help, sign-in, repository and next-step links produce `open-url` messages; in
   a standalone browser they still open normally.
8. A `theme` message changes the wizard theme without a reload.
9. `POST /api/shutdown?token=…` returns 200, wakes a waiting action reader and unwinds setup.
10. `./scripts/Test-PowerShell.ps1` passes.

## Rollout

- The contract is version 1. Additive optional fields keep version 1; breaking changes bump it.
- The PPTB tool supports the handshake and bridge when present. It also works with older releases
  by capturing the URL from the setup process output, but those releases cannot deliver the bridge,
  completion state or theme; external links from those releases cannot be bridged.
- The tool's README and marketplace listing must state the supported setup versions once the
  upstream release ships.

## Security notes

- The loopback token is a bearer credential for the local wizard. Treat it as a secret: user-only
  file permissions, no logging, no telemetry, clear it on exit.
- The parent `frame-src` exception is broad (`127.0.0.1:*`) because setup chooses a free port. The
  launcher validates the handshake and only ever assigns the iframe `src` from a validated URL.
- The wizard bridge must not accept commands from the parent. The only parent-to-wizard message is
  `theme`.
- Never include Entra tokens, client secrets or service-account credentials in the handshake or
  messages.
