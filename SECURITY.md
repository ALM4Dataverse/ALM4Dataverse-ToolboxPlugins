# Security policy

## Supported versions

Security fixes are provided for the latest published version of each tool.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Use the repository's **Security** tab
and choose **Report a vulnerability** to start a private report.

Include the affected tool version, reproduction steps and any relevant logs. Remove tokens,
connection strings, tenant IDs and environment URLs before attaching logs.

The tool never stores setup secrets or the loopback wizard token. Worker logs redact `token=...`
values. If you believe a credential was exposed, revoke it with the provider first.
