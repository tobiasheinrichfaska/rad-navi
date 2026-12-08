# Security Policy

rad-navi is a client-side React library (no server, no network access, no stored secrets).

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Use GitHub's private vulnerability
reporting (Security tab → "Report a vulnerability") on this repository.

You can expect an answer within a few days. Fixes are released as a new version; the package is not
published to npm, apps take it by Git tag (v0.1.0, v0.1.1, v0.2.0).

## Scope

Supported: the latest version on `main` and the latest Git tag (currently v0.2.0). Older tags do not
get fixes: move to the latest tag. Fixes land on `main` first and reach the next tag from there.
