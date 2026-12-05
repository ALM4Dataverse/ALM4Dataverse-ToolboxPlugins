# ALM4Dataverse launcher contract

Launchers such as the Power Platform ToolBox tool and the planned XrmToolBox tool attach to
the ALM4Dataverse setup wizard without copying a tokenized URL. The contract has two parts:

| File | Purpose |
| --- | --- |
| [`setup-host.schema.json`](./setup-host.schema.json) | Handshake written by setup to `<workingDirectory>/.alm4dataverse/setup-host.json` |
| [`web-message.schema.json`](./web-message.schema.json) | `postMessage` messages between the embedded wizard and its launcher |

## Handshake

Setup writes the handshake when the browser host starts and updates it on state changes.
The loopback server touches `<workingDirectory>/.alm4dataverse/setup-host.heartbeat` while it
is alive, so an idle prompt does not look like a dead host. Launchers poll the handshake,
validate it strictly, and load `url` into their embedded browser. When setup finishes or
stops, `finished` or `cancelled` is set, `token` and `url` are cleared, and `result` or
`error` explains the outcome.

Rules for launchers:

1. Reject a `schemaVersion` you do not understand.
2. Reject `browserAccess` values other than `Local`; remote/forwarded hosts cannot be embedded
   reliably.
3. Require the `url` host to be `127.0.0.1`, the scheme to be `http`, and the `token` query
   value to equal `token`.
4. Treat a handshake as stale when it is not finished, `updatedAt` is older than 30 seconds,
   and the sibling `setup-host.heartbeat` is also older than 30 seconds.
5. Never persist, log, or transmit `token`. Mask it in diagnostics.
6. Ignore a handshake that is finished or cancelled, except to show the result.

Rules for setup:

1. Write the file with user-only permissions and replace it atomically.
2. Keep the token local. It is a short-lived loopback access token, not an Entra token.
3. Clear `token` and `url` as soon as the host stops.
4. Touch `setup-host.heartbeat` from the state-poll path and remove it on exit.
5. Leave the file in place after a finish so a launcher can show the result. A new run
   overwrites it.

## Web messages

The wizard only uses these messages when it is embedded (`window.parent !== window`). It
keeps working unchanged in a normal browser tab.

| Type | Direction | Meaning |
| --- | --- | --- |
| `open-url` | wizard → launcher | Open an external `http(s)` URL. Used for help, repository, sign-in and next-step links. |
| `copy` | wizard → launcher | Copy text to the clipboard. Fallback when the browser blocks clipboard access in an iframe. |
| `state` | wizard → launcher | Current section, title, provider and repository. Used by the native chrome. |
| `finished` | wizard → launcher | Setup completed. Carries the same result shape as the handshake. |
| `heartbeat` | wizard → launcher | Liveness signal; sent at least every 10 seconds while idle. |
| `theme` | launcher → wizard | Applies the launcher's light or dark theme. |

Launchers must validate `event.source`, `event.origin`, `source`, `version`, `type`, and any
URL scheme before acting. They must not trust message content beyond the documented fields.

## Versioning

Both schemas are versioned by their `schemaVersion`/`version` field. Additive optional fields
keep the same version. Breaking changes bump the version and require a coordinated launcher
release. Setup should ignore unknown fields it receives and never send secrets beyond `token`
in the handshake.

## Reference fixtures

- [`setup-host.example.json`](./setup-host.example.json) is a valid handshake for tests and
  documentation. All values are reserved examples.
