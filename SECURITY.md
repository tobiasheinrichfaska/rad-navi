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

## Repository protection

The GitHub repository has CodeQL code scanning (default setup, check `Analyze (javascript-typescript)`),
secret scanning with push protection, and two rulesets: release tags (`v*`) cannot be deleted, moved or
rewritten (except by repository administrators, who can bypass the ruleset), and `main` takes changes by pull request only, with the checks `Tests (Node 22)` and
`Tests (Node 24)` passing and a linear history (no force push, no deletion).
