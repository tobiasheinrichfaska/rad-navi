# Contributing

Thank you for your interest in contributing!

## Contributor License Agreement

By submitting a Pull Request or other contribution to this repository, you agree to the
following terms:

> You irrevocably grant Tobias Heinrich a perpetual, worldwide, non-exclusive, royalty-free
> copyright license to reproduce, prepare derivative works of, publicly display, publicly
> perform, sublicense, and distribute your Contributions under any license Tobias Heinrich
> chooses, including proprietary commercial licenses. You confirm that you have the right
> to grant this license and that your Contributions do not infringe third-party rights.

By submitting code you confirm that you have read and accepted these terms.

## How to Contribute

- Open an Issue before starting significant work so we can align on scope.
- Fork the repository, make your changes on a feature branch, then open a Pull Request.
- Follow the existing code style and conventions: CLAUDE.md describes the project conventions of this repository.
- Requirements: Node `>=22 <25` (the `engines` range, which is what an install by Git tag needs); for development
  Node `>=22.12` is needed, because vitest 5 (`^22.12 || ^24 || >=26`) and vite 8 (`>=22.12`) declare it (whether `engines` should say so too,
  together with the Node 23 question, is the owner's decision); install the dependencies with `npm ci`. On a fresh Linux machine the
  browser tests also need Chromium and its system libraries: `npx playwright install --with-deps chromium`.
- Do not commit app data, real names or names of private projects: this repository is public (see "Key
  rules" in CLAUDE.md), and so is its git history.
- `manual_tests/` and `docs/wochenpruefung.md` are written in German; the code, its comments and the
  other documentation are in English.
- Keep Pull Requests focused — one logical change per PR.
- Before opening a PR run `npm run typecheck`, `npm run format:check`, `npm test`, `npm run build` and
  the browser tests `npm run e2e` (Chromium via Playwright). The browser tests use React's
  development build by default; `RAD_NAVI_E2E_NODE_ENV=production npm run e2e` runs them against the
  minified production build (CI runs the default; run the production one too for a change that touches
  rendering). CI has no Inter font (the 26 Inter variants of `name-width.spec.ts` are skipped there): a new
  or changed browser test must pass with and without Inter, see `docs/wochenpruefung.md` item 1.

## Code of Conduct

Be respectful and constructive. Issues and PRs that are abusive or off-topic will be closed.
