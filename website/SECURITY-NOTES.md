# Website dependency review

Reviewed for the 1.0 candidate on 31 October 2026. Run `npm audit` again before
publishing; advisory data can change without a source change.

The website archive and GitHub Pages deployment contain static files. They do
not deploy Node, Docusaurus' local preview server or its build dependencies.
Only build this repository and preview its output with trusted configuration.
Keep local preview servers bound to localhost.

The lockfile updates and scoped overrides remove all reported high and critical
advisories from the current website dependency tree. The tooling and extension
trees report no advisories. Both full website builds and extension packaging
must pass after changing an override.

Two underlying website build advisories remain. npm also reports their
dependent packages, so its total is larger than two:

| Dependency | Advisory | Scope and decision |
|---|---|---|
| `deepmerge` 4.3.1 | [GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4), low | Used by the SVG build tool. It processes repository-controlled settings. There is no patched release in its current major; retain the installed version and recheck upstream. |
| `minimatch` before 11.0.1 | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), moderate | Used by Docusaurus' build/preview tools with repository-controlled globs. A global override to 11 would break callers that use the older function export. Retain those versions until their callers support the new API. |

The extension packaging tool already uses the newer minimatch API, so its
override to 11.0.1 is scoped to `@vscode/vsce`. Website overrides select
`tinypool` 2.1.2, `serialize-javascript` 7.1.3, `qs` 6.17.1 and `uuid` 11.1.1
under `sockjs`. Keep these pins until the parent packages accept patched
versions themselves.
